"use client"

import { useEffect, useEffectEvent, useRef } from "react"
import { useGameStore, GameTurnState, occupiedGridKeys, type SelectedPoi } from "@/stores/game-store"
import { useNotificationStore } from "@/stores/notification-store"
import { useDeckStore } from "@/stores/deck-store"
import { usePubStore } from "@/stores/pub-store"
import { useSpireStore, useTowerStore } from "@/stores/church-store"
import { usePhoneStore } from "@/stores/phone-store"
import { useSchoolStore } from "@/stores/school-store"
import { useRouteStore } from "@/stores/route-store"
import { trpc } from "@/lib/trpc/client"
import { latLngToGridKey, nearestRoadPosition, reachableRoadGrids, gridKeyToLatLng, shortestPath, gridHasABRoad, gridHasRoad, railwayStations } from "@/lib/road-data"
import { detectPoiVisits } from "@/lib/poi-detection"
import { POI_CATEGORY_LABELS, type PoiCategory } from "@/lib/poi-categories"
import { firstPathTrigger } from "@/lib/deck-triggers"
import { resolveEdgeCard, resolveMotorwayCard } from "@/lib/card-resolution"
import { type GameBounds } from "@/lib/area-size"
import { type DeckType, type ChanceCard, type EdgeCard, type MotorwayCard } from "@/lib/card-decks"
import { useShallow } from "zustand/react/shallow"

const BOT_TURN_CHECK_ATTEMPTS = 8
const BOT_TURN_CHECK_INTERVAL_MS = 1500

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

function rollDie(): number {
  return Math.floor(Math.random() * 6) + 1
}
import { log } from "@/lib/utils"

function distanceSq(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = lat2 - lat1
  const dLng = lng2 - lng1
  return dLat * dLat + dLng * dLng
}

function chooseTarget(
  visitedPois: string[],
  selectedPois: SelectedPoi[] | null,
  startLat: number | null,
  startLng: number | null,
  botLat: number,
  botLng: number,
): { lat: number; lng: number } | null {
  if (selectedPois && selectedPois.length > 0) {
    const visitedSet = new Set(visitedPois)
    const unvisited = selectedPois.filter(
      (poi) => !visitedSet.has(`${poi.category}:${poi.osmId}`)
    )

    if (unvisited.length > 0) {
      let nearest = unvisited[0]
      let nearestDist = distanceSq(botLat, botLng, nearest.lat, nearest.lng)
      for (let i = 1; i < unvisited.length; i++) {
        const d = distanceSq(botLat, botLng, unvisited[i].lat, unvisited[i].lng)
        if (d < nearestDist) {
          nearestDist = d
          nearest = unvisited[i]
        }
      }
      return { lat: nearest.lat, lng: nearest.lng }
    }
  }

  if (startLat != null && startLng != null) {
    return { lat: startLat, lng: startLng }
  }

  return null
}

function pickBestEndpoint(
  candidates: string[],
  target: { lat: number; lng: number },
): string {
  let best = candidates[0]
  let bestDist = Infinity
  for (const gridKey of candidates) {
    const [lat, lng] = gridKeyToLatLng(gridKey)
    const d = distanceSq(lat, lng, target.lat, target.lng)
    if (d < bestDist) {
      bestDist = d
      best = gridKey
    }
  }
  return best
}

export default function BotTurnPlayer() {
  const {
    currentPlayerName,
    players,
    sessionId,
    playerId,
    phase,
    gameTurnState,
    selectedPois,
    poiCandidates,
    pickingPlayerIndex,
    setDiceResult,
    setDiceValues,
    setDiceRolling,
    setGameTurnState,
    setCurrentPlayer,
    clearGridSelections,
    setPlayerStartGridKey,
    setMovementPath,
    setPendingServerUpdate,
    gameBounds,
  } = useGameStore(useShallow((s) => ({ currentPlayerName: s.currentPlayerName, players: s.players, sessionId: s.sessionId, playerId: s.playerId, phase: s.phase, gameTurnState: s.gameTurnState, selectedPois: s.selectedPois, poiCandidates: s.poiCandidates, pickingPlayerIndex: s.pickingPlayerIndex, setDiceResult: s.setDiceResult, setDiceValues: s.setDiceValues, setDiceRolling: s.setDiceRolling, setGameTurnState: s.setGameTurnState, setCurrentPlayer: s.setCurrentPlayer, clearGridSelections: s.clearGridSelections, setPlayerStartGridKey: s.setPlayerStartGridKey, setMovementPath: s.setMovementPath, setPendingServerUpdate: s.setPendingServerUpdate, gameBounds: s.gameBounds })))
  const { addNotification } = useNotificationStore(useShallow((s) => ({ addNotification: s.addNotification })))
  const { missedTurns, decrementMissedTurns, obstructions } = useDeckStore(useShallow((s) => ({ missedTurns: s.missedTurns, decrementMissedTurns: s.decrementMissedTurns, obstructions: s.obstructions })))
  const routeStart = useRouteStore((s) => s.startingPosition)
  const gameStart = useGameStore((s) => s.startPosition)
  const pubs = usePubStore(s => s.pubs)
  const spires = useSpireStore(s => s.spires)
  const towers = useTowerStore(s => s.towers)
  const phones = usePhoneStore(s => s.phones)
  const schools = useSchoolStore(s => s.schools)
  const pickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const turnTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())
  const activeBotRef = useRef<string | null>(null)
  const endTurnSentRef = useRef<string | null>(null)

  const rollDiceMutation = trpc.game.rollDice.useMutation()
  const endTurnMutation = trpc.game.endTurn.useMutation()
  const skipMissedTurnMutation = trpc.game.skipMissedTurn.useMutation()
  const applyChanceEffectMutation = trpc.game.applyChanceEffect.useMutation()
  const placeObstructionMutation = trpc.game.placeObstruction.useMutation()
  const removeObstructionMutation = trpc.game.removeObstruction.useMutation()
  const pickPoiMutation = trpc.game.pickPoi.useMutation()
  const drawDeckCardMutation = trpc.game.drawDeckCard.useMutation()
  const updatePositionMutation = trpc.game.updatePosition.useMutation()
  const utils = trpc.useUtils()
  const botReturnToStartRef = useRef(false)
  const extraThrowForBotRef = useRef<string | null>(null)
  const botCollectedPoiRef = useRef<string[]>([])

  const currentPicker = players[pickingPlayerIndex % players.length]
  const isBotNeedingPick = phase === "picking"
    && currentPicker?.name.startsWith("Bot ")

  const isBotNeedingRoll = phase === "playing"
    && currentPlayerName?.startsWith("Bot ")
    && gameTurnState === GameTurnState.ROLL_DICE

  const isBotNeedingMove = phase === "playing"
    && currentPlayerName?.startsWith("Bot ")
    && gameTurnState === GameTurnState.DICE_ROLLED

  function clearTurnTimers() {
    for (const timer of turnTimersRef.current) {
      clearTimeout(timer)
    }
    turnTimersRef.current.clear()
  }

  function isBotsTurn(botName: string): boolean {
    const state = useGameStore.getState()
    return activeBotRef.current === botName
      && state.phase === "playing"
      && state.currentPlayerName === botName
  }

  function scheduleForBot(botName: string, delayMs: number, action: () => void) {
    const timer = setTimeout(() => {
      turnTimersRef.current.delete(timer)
      if (isBotsTurn(botName)) {
        action()
      }
    }, delayMs)
    turnTimersRef.current.add(timer)
  }

  function releaseBot(botName: string) {
    if (activeBotRef.current === botName) {
      activeBotRef.current = null
    }
  }

  function playBotPick() {
    if (!sessionId || !playerId) return
    const state = useGameStore.getState()
    const candidates = state.poiCandidates ?? []
    const picked = new Set((state.selectedPois ?? []).map(p => p.category))
    const categories = ["pub", "spire", "tower", "phone", "school"]
    const activeCategory = categories.find(c => !picked.has(c))
    if (!activeCategory) return
    const eligible = candidates.filter(c => c.category === activeCategory)
    if (eligible.length === 0) return
    const chosen = randomItem(eligible)
    pickPoiMutation.mutate({ sessionId, playerId, osmId: chosen.osmId, category: chosen.category })
  }

  function advanceToNextPlayer(botName: string) {
    if (useGameStore.getState().currentPlayerName !== botName) {
      releaseBot(botName)
      return
    }
    clearTurnTimers()
    botCollectedPoiRef.current = []
    botReturnToStartRef.current = false
    const state = useGameStore.getState()
    const currentIndex = state.players.findIndex(p => p.name === botName)
    const nextIndex = (currentIndex + 1) % state.players.length
    const nextPlayer = state.players[nextIndex]

    clearGridSelections()
    setPlayerStartGridKey(null)
    setDiceResult(null)
    setDiceValues(null)
    setDiceRolling(false)
    setMovementPath([])
    setGameTurnState(GameTurnState.ROLL_DICE)
    if (nextPlayer) {
      setCurrentPlayer(nextPlayer.name)
    }
    setPendingServerUpdate(true)
    releaseBot(botName)
  }

  function processBotCardEffect(botName: string, card: ChanceCard): Promise<unknown> | null {
    if (!sessionId || !playerId) return null
    let request: Promise<unknown> | null = null

    const deckStore = useDeckStore.getState()
    const effect = card.effect

    switch (effect.type) {
      case "miss_turn":
        request = applyChanceEffectMutation.mutateAsync({
          sessionId,
          playerId,
          effectType: "miss_turn",
          missedTurns: effect.turns,
        })
        deckStore.setMissedTurns(botName, effect.turns)
        break

      case "return_to_start":
        request = applyChanceEffectMutation.mutateAsync({
          sessionId,
          playerId,
          effectType: "return_to_start",
        })
        botReturnToStartRef.current = true
        break

      case "extra_throw":
        extraThrowForBotRef.current = botName
        request = applyChanceEffectMutation.mutateAsync({
          sessionId,
          playerId,
          effectType: "extra_throw",
        })
        break

      case "shortcut_token":
        request = applyChanceEffectMutation.mutateAsync({
          sessionId,
          playerId,
          effectType: "shortcut_token",
          shortcutColor: effect.color,
        })
        break

      case "place_obstruction": {
        const botPlayer = useGameStore.getState().players.find(p => p.name === botName)
        if (botPlayer) {
          const snapped = nearestRoadPosition(botPlayer.position[0], botPlayer.position[1])
          const pos = snapped ?? botPlayer.position
          const nearGridKey = latLngToGridKey(pos[0], pos[1])
          const nearby = reachableRoadGrids(nearGridKey, 3, new Set(), gameBounds)
          if (nearby && nearby.size > 0) {
            const keys = [...nearby.keys()]
            const gridKey = randomItem(keys)
            deckStore.addObstruction({ gridKey, color: effect.color, placedByPlayerId: playerId })
            placeObstructionMutation.mutate({ sessionId, playerId, gridKey, color: effect.color })
          }
        }
        break
      }

      case "remove_obstruction": {
        const matching = deckStore.obstructions.filter(o => o.color === effect.color)
        if (matching.length > 0) {
          const target = randomItem(matching)
          deckStore.removeObstruction(target.gridKey)
          removeObstructionMutation.mutate({ sessionId, gridKey: target.gridKey })
        }
        break
      }
    }
    return request
  }

  function findBotMidMovementTrigger(
    path: string[],
    gameBounds: GameBounds | null
  ): { type: "edge" | "motorway"; gridKey: string; stepsUsed: number } | null {
    return firstPathTrigger(path, gameBounds, railwayStations())
  }

  function computeBotPath(botName: string, total: number) {
    const players = useGameStore.getState().players
    const obstructions = useDeckStore.getState().obstructions
    const botPlayer = players.find(p => p.name === botName)
    if (!botPlayer) return null

    const snapped = nearestRoadPosition(botPlayer.position[0], botPlayer.position[1])
    const pos = snapped ?? botPlayer.position
    const startGridKey = latLngToGridKey(pos[0], pos[1])

    const excluded = new Set<string>()
    for (const o of obstructions) {
      excluded.add(o.gridKey)
    }
    const occupied = occupiedGridKeys(players, botName)
    for (const key of occupied) {
      excluded.add(key)
    }

    const reachable = reachableRoadGrids(startGridKey, total, excluded, gameBounds)
    let destinationGridKey: string | null = null
    let destination: [number, number] | null = null

    if (reachable && reachable.size > 0) {
      const exactStepGrids = [...reachable.entries()]
        .filter(([, steps]) => steps === total)
        .map(([key]) => key)

      const abEndpoints = exactStepGrids.filter(gridHasABRoad)
      const roadEndpoints = abEndpoints.length > 0 ? abEndpoints : exactStepGrids.filter(gridHasRoad)
      const candidateEndpoints = roadEndpoints.length > 0 ? roadEndpoints : exactStepGrids

      if (candidateEndpoints.length > 0) {
        const target = chooseTarget(
          botPlayer.visitedPois,
          selectedPois,
          gameStart ? gameStart[0] : (routeStart?.lat ?? null),
          gameStart ? gameStart[1] : (routeStart?.lng ?? null),
          pos[0],
          pos[1],
        )

        if (target) {
          destinationGridKey = pickBestEndpoint(candidateEndpoints, target)
        } else {
          destinationGridKey = randomItem(candidateEndpoints)
        }
        destination = gridKeyToLatLng(destinationGridKey)
      }
    }

    let finalDestination = destination
    let finalDestinationGridKey = destinationGridKey

    if (destinationGridKey) {
      const path = shortestPath(startGridKey, destinationGridKey, total, excluded, gameBounds)
      if (path) {
        const midResult = findBotMidMovementTrigger(path, gameBounds)
        if (midResult) {
          const deckStore = useDeckStore.getState()
          deckStore.queueDraw(midResult.type)
          const card = deckStore.processNextDraw()
          if (card) {
            let resolvedGridKey: string | null = null
            if (card.deck === "edge" && gameBounds) {
              resolvedGridKey = resolveEdgeCard(card as EdgeCard, midResult.gridKey, gameBounds)
            } else if (card.deck === "motorway") {
              resolvedGridKey = resolveMotorwayCard(card as MotorwayCard, midResult.gridKey, gameBounds)
            }

            if (resolvedGridKey) {
              const remaining = total - midResult.stepsUsed

              if (remaining > 0) {
                const newReachable = reachableRoadGrids(resolvedGridKey, remaining, excluded, gameBounds)
                const newExact = [...newReachable.entries()]
                  .filter(([, steps]) => steps === remaining)
                  .map(([key]) => key)
                const newAb = newExact.filter(gridHasABRoad)
                const newRoad = newAb.length > 0 ? newAb : newExact.filter(gridHasRoad)
                const newCandidates = newRoad.length > 0 ? newRoad : newExact

                if (newCandidates.length > 0) {
                  const newPicked = randomItem(newCandidates)
                  finalDestination = gridKeyToLatLng(newPicked)
                  finalDestinationGridKey = newPicked
                } else {
                  finalDestination = gridKeyToLatLng(resolvedGridKey)
                  finalDestinationGridKey = resolvedGridKey
                }
              } else {
                finalDestination = gridKeyToLatLng(resolvedGridKey)
                finalDestinationGridKey = resolvedGridKey
              }
            }
            deckStore.clearDrawnCard()
          }
        }
      }
    }

    const movePath = finalDestinationGridKey
      ? shortestPath(startGridKey, finalDestinationGridKey, total, excluded, gameBounds) ?? undefined
      : undefined

    return { finalDestination, finalDestinationGridKey, movePath, startGridKey, excluded }
  }

  function botMoveAndEndTurn(botName: string, total: number, dice1: number, dice2: number) {
    if (!sessionId || !playerId) return

    const result = computeBotPath(botName, total)
    if (!result) {
      releaseBot(botName)
      return
    }
    const { finalDestination, finalDestinationGridKey, movePath } = result

    if (movePath && movePath.length > 0) {
      setMovementPath(movePath)
    }

    scheduleForBot(botName, 1400, () => {
      botExecuteMove(botName, dice1, dice2, finalDestination, finalDestinationGridKey, movePath)
    })
  }

  function botExecuteMove(
    botName: string,
    dice1: number,
    dice2: number,
    finalDestination: [number, number] | null,
    finalDestinationGridKey: string | null,
    movePath: string[] | undefined,
  ) {
    if (!sessionId || !playerId) return

    const players = useGameStore.getState().players
    const botPlayer = players.find(p => p.name === botName)
    if (!botPlayer) {
      releaseBot(botName)
      return
    }

    if (finalDestination) {
      const routeWaypoints: [number, number][] = [botPlayer.position]
      if (movePath) {
        for (const key of movePath) {
          routeWaypoints.push(gridKeyToLatLng(key))
        }
      } else {
        routeWaypoints.push(finalDestination)
      }
      useGameStore.getState().setPlayers(
        players.map(p =>
          p.name === botName
            ? { ...p, previousPosition: p.position, position: finalDestination!, completedRoute: routeWaypoints }
            : p
        )
      )
    }

    const effectiveGridKey = finalDestinationGridKey
      ?? latLngToGridKey(botPlayer.position[0], botPlayer.position[1])

    let visitedPoiIds: string[] = []
    const visits = detectPoiVisits(effectiveGridKey, pubs, spires, towers, phones, schools, selectedPois, movePath)
    visitedPoiIds = visits.map(v => v.id)

    if (visits.length > 0) {
      const categoryLabel = POI_CATEGORY_LABELS[visits[0].category as PoiCategory] ?? visits[0].category
      addNotification(`${botName} visited ${categoryLabel}`, "success")
    }

    if (dice1 === dice2) {
      const deckStore = useDeckStore.getState()
      const colors = ["blue", "yellow", "green"] as const
      if (dice1 <= 4) {
        const botPlayer = useGameStore.getState().players.find(p => p.name === botName)
        if (botPlayer) {
          const snapped = nearestRoadPosition(botPlayer.position[0], botPlayer.position[1])
          const pos = snapped ?? botPlayer.position
          const nearGridKey = latLngToGridKey(pos[0], pos[1])
          const nearby = reachableRoadGrids(nearGridKey, 3, new Set(), gameBounds)
          if (nearby && nearby.size > 0) {
            const keys = [...nearby.keys()].filter(gridHasABRoad)
            const pool = keys.length > 0 ? keys : [...nearby.keys()]
            const gridKey = randomItem(pool)
            const color = randomItem(colors)
            deckStore.addObstruction({ gridKey, color, placedByPlayerId: playerId })
            placeObstructionMutation.mutate({ sessionId, playerId, gridKey, color })
          }
        }
      } else if (deckStore.obstructions.length > 0) {
        const target = randomItem(deckStore.obstructions)
        deckStore.removeObstruction(target.gridKey)
        removeObstructionMutation.mutate({ sessionId, gridKey: target.gridKey })
      }
    }

    if (visitedPoiIds.length > 0 && sessionId && playerId) {
      drawDeckCardMutation.mutate(
        { sessionId, playerId, deckType: "chance" },
        {
          onSuccess: async (result) => {
            if (result?.card && result.card.deck === "chance") {
              const request = processBotCardEffect(botName, result.card as ChanceCard)
              if (request) {
                await request.catch((error: unknown) => log.error("applyChanceEffect failed", error))
              }
            }
            completeBotTurn(botName, finalDestination, visitedPoiIds, movePath)
          },
          onError: () => {
            completeBotTurn(botName, finalDestination, visitedPoiIds, movePath)
          },
        },
      )
      return
    }

    completeBotTurn(botName, finalDestination, visitedPoiIds, movePath)
  }

  function completeBotTurn(
    botName: string,
    finalDestination: [number, number] | null,
    visitedPoiIds: string[],
    movePath: string[] | undefined,
  ) {
    if (!sessionId || !playerId) return
    if (!isBotsTurn(botName)) return

    if (visitedPoiIds.length > 0) {
      botCollectedPoiRef.current = [...new Set([...botCollectedPoiRef.current, ...visitedPoiIds])]
    }

    if (extraThrowForBotRef.current === botName) {
      extraThrowForBotRef.current = null
      botReturnToStartRef.current = false
      if (finalDestination) {
        updatePositionMutation.mutate({
          sessionId,
          playerId,
          lat: finalDestination[0],
          lng: finalDestination[1],
        })
      }
      clearGridSelections()
      setPlayerStartGridKey(null)
      setDiceResult(null)
      setDiceValues(null)
      setGameTurnState(GameTurnState.ROLL_DICE)
      scheduleForBot(botName, 1500, () => playBotTurn(botName))
      return
    }

    const start = useGameStore.getState().startPosition
    const returnedToStart = botReturnToStartRef.current && start
    botReturnToStartRef.current = false
    const destination = returnedToStart ? start : finalDestination
    const endPath = returnedToStart ? [latLngToGridKey(start[0], start[1])] : movePath
    const allVisited = [...new Set([...botCollectedPoiRef.current, ...visitedPoiIds])]
    botCollectedPoiRef.current = []

    if (endTurnSentRef.current === botName) return
    endTurnSentRef.current = botName
    endTurnMutation.mutate({
      sessionId,
      playerId,
      botName,
      newLat: destination?.[0],
      newLng: destination?.[1],
      visitedPoiIds: allVisited.length > 0 ? allVisited : undefined,
      movePath: endPath,
    }, {
      onSuccess: () => {
        endTurnSentRef.current = null
        advanceToNextPlayer(botName)
        void utils.game.state.invalidate()
      },
      onError: (error) => {
        endTurnSentRef.current = null
        log.warn(`[BotTurnPlayer] endTurn rejected for ${botName}: ${error.message}`)
        setPendingServerUpdate(false)
        releaseBot(botName)
        void utils.game.state.invalidate()
      },
    })
  }

  function resumeBotMove(botName: string) {
    if (!sessionId || !playerId) return

    const state = useGameStore.getState()
    const storedDiceValues = state.diceValues
    const total = state.diceResult
    if (!total || !storedDiceValues) {
      playBotTurn(botName)
      return
    }

    setPendingServerUpdate(true)
    botMoveAndEndTurn(botName, total, storedDiceValues[0], storedDiceValues[1])
  }

  function playBotTurn(botName: string) {
    if (!sessionId || !playerId) return

    const botMissed = useDeckStore.getState().missedTurns[botName] ?? 0
    if (botMissed > 0) {
      decrementMissedTurns(botName)
      setPendingServerUpdate(true)
      skipMissedTurnMutation.mutate({ sessionId, playerId, botName }, {
        onSuccess: () => {
          advanceToNextPlayer(botName)
          void utils.game.state.invalidate()
        },
        onError: () => {
          setPendingServerUpdate(false)
          releaseBot(botName)
        },
      })
      return
    }

    const dice1 = rollDie()
    const dice2 = rollDie()
    const total = dice1 + dice2

    setPendingServerUpdate(true)
    setDiceRolling(true)

    rollDiceMutation.mutate({
      sessionId,
      playerId,
      botName,
      dice1,
      dice2,
    }, {
      onError: (error) => {
        log.warn(`[BotTurnPlayer] rollDice rejected for ${botName}: ${error.message}`)
        clearTurnTimers()
        setDiceRolling(false)
        setPendingServerUpdate(false)
        releaseBot(botName)
        void utils.game.state.invalidate()
      },
    })

    scheduleForBot(botName, 2000, () => {
      setDiceRolling(false)
      setDiceValues([dice1, dice2])
      useGameStore.getState().handleDiceRoll(total)

      scheduleForBot(botName, 3000, () => {
        botMoveAndEndTurn(botName, total, dice1, dice2)
      })
    })
  }

  const startBotPick = useEffectEvent(() => {
    playBotPick()
  })

  const cancelTurnTimers = useEffectEvent(() => {
    clearTurnTimers()
  })

  async function serverAgreesBotsTurn(botName: string, resuming: boolean): Promise<boolean> {
    if (!sessionId) return false
    try {
      const server = await utils.game.state.fetch({ sessionId }, { staleTime: 0 })
      if (!server || server.phase !== "playing") return false
      const serverPlayer = server.players[server.currentTurn]
      if (serverPlayer?.name !== botName) return false
      return resuming ? server.dice1 !== null : server.dice1 === null
    } catch (error) {
      log.warn(`[BotTurnPlayer] could not check server turn for ${botName}:`, error)
      return false
    }
  }

  function confirmThenPlay(botName: string, resuming: boolean, attempt: number) {
    void serverAgreesBotsTurn(botName, resuming).then((agreed) => {
      if (!isBotsTurn(botName)) return
      if (agreed) {
        if (resuming) {
          resumeBotMove(botName)
        } else {
          playBotTurn(botName)
        }
        return
      }
      if (attempt < BOT_TURN_CHECK_ATTEMPTS) {
        log.info(`[BotTurnPlayer] server does not show ${botName} ready yet, checking again (attempt ${attempt})`)
        scheduleForBot(botName, BOT_TURN_CHECK_INTERVAL_MS, () => confirmThenPlay(botName, resuming, attempt + 1))
        return
      }
      log.warn(`[BotTurnPlayer] server never confirmed ${botName}'s turn, standing the bot down`)
      releaseBot(botName)
      void utils.game.state.invalidate()
    })
  }

  const startBotTurn = useEffectEvent((botName: string, resuming: boolean) => {
    scheduleForBot(botName, 900, () => confirmThenPlay(botName, resuming, 1))
  })

  useEffect(() => {
    return () => {
      clearTurnTimers()
      activeBotRef.current = null
      if (pickTimerRef.current) clearTimeout(pickTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!isBotNeedingPick || !sessionId || !playerId) return

    if (pickTimerRef.current) clearTimeout(pickTimerRef.current)

    pickTimerRef.current = setTimeout(() => {
      startBotPick()
    }, 1200)

    return () => {
      if (pickTimerRef.current) clearTimeout(pickTimerRef.current)
    }
  }, [isBotNeedingPick, pickingPlayerIndex, sessionId, playerId])

  useEffect(() => {
    const activeBot = activeBotRef.current
    if (activeBot && (activeBot !== currentPlayerName || phase !== "playing")) {
      cancelTurnTimers()
      activeBotRef.current = null
    }

    if ((!isBotNeedingRoll && !isBotNeedingMove) || !sessionId || !playerId || !currentPlayerName) return
    if (activeBotRef.current === currentPlayerName) return

    const botName = currentPlayerName
    const resuming = !!isBotNeedingMove
    activeBotRef.current = botName
    startBotTurn(botName, resuming)
  }, [isBotNeedingRoll, isBotNeedingMove, currentPlayerName, phase, sessionId, playerId])

  return null
}
