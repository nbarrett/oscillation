"use client"

import { useEffect, useRef } from "react"
import { trpc } from "@/lib/trpc/client"
import { useGameStore, GameTurnState, type Player, type GamePhase, type ActivityEntry } from "@/stores/game-store"
import { useNotificationStore } from "@/stores/notification-store"
import { useDeckStore } from "@/stores/deck-store"
import { areaSizeBounds, type AreaSize } from "@/lib/area-size"
import { gridKeyToLatLng, setPathfindingBounds } from "@/lib/road-data"
import { log } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"

function samePlayers(local: Player[], next: Player[]): boolean {
  if (local.length !== next.length) return false
  for (let i = 0; i < next.length; i++) {
    const a = local[i]
    const b = next[i]
    if (a.name !== b.name || a.iconType !== b.iconType) return false
    if (a.position[0] !== b.position[0] || a.position[1] !== b.position[1]) return false
    if (a.hasReturnedToStart !== b.hasReturnedToStart) return false
    if ((a.visitedPois?.length ?? 0) !== (b.visitedPois?.length ?? 0)) return false
    if (JSON.stringify(a.tokens ?? {}) !== JSON.stringify(b.tokens ?? {})) return false
    if (a.previousPosition || b.previousPosition || a.completedRoute || b.completedRoute) return false
  }
  return true
}

export default function GameSync() {
  const { sessionId, playerId, players: localPlayers, setPlayers, setCurrentPlayer, setDiceResult, setDiceValues, setGameTurnState, setLocalPlayerName, setAreaSize, setGameBounds, setPhase, setCreatorPlayerId, setSelectedPois, setPoiCandidates, setPickingPlayerIndex, setWinnerName, leaveSession, setTokenInventory, setActivityLog, setRemotePreviewPath, setStartPosition } = useGameStore(useShallow((s) => ({ sessionId: s.sessionId, playerId: s.playerId, players: s.players, setPlayers: s.setPlayers, setCurrentPlayer: s.setCurrentPlayer, setDiceResult: s.setDiceResult, setDiceValues: s.setDiceValues, setGameTurnState: s.setGameTurnState, setLocalPlayerName: s.setLocalPlayerName, setAreaSize: s.setAreaSize, setGameBounds: s.setGameBounds, setPhase: s.setPhase, setCreatorPlayerId: s.setCreatorPlayerId, setSelectedPois: s.setSelectedPois, setPoiCandidates: s.setPoiCandidates, setPickingPlayerIndex: s.setPickingPlayerIndex, setWinnerName: s.setWinnerName, leaveSession: s.leaveSession, setTokenInventory: s.setTokenInventory, setActivityLog: s.setActivityLog, setRemotePreviewPath: s.setRemotePreviewPath, setStartPosition: s.setStartPosition })))
  const { addNotification } = useNotificationStore(useShallow((s) => ({ addNotification: s.addNotification })))
  const { initDecks, setObstructions, setMissedTurns } = useDeckStore(useShallow((s) => ({ initDecks: s.initDecks, setObstructions: s.setObstructions, setMissedTurns: s.setMissedTurns })))
  const hasCheckedSession = useRef(false)
  const previousPlayerNamesRef = useRef<string[]>([])
  const previousPhaseRef = useRef<string | null>(null)
  const lastProcessedMoveRef = useRef<string | null>(null)
  const lastActivityLengthRef = useRef<number>(0)
  const pendingTicksRef = useRef(0)
  const newestUpdateRef = useRef<{ sessionId: string; at: number } | null>(null)

  const phase = useGameStore((s) => s.phase)
  const pollInterval = phase === "playing" ? 2500 : 5000

  const { data: gameState, isFetched } = trpc.game.state.useQuery(
    { sessionId: sessionId! },
    {
      enabled: !!sessionId,
      refetchInterval: () => {
        if (typeof document !== "undefined" && document.hidden) return 12000
        return pollInterval
      },
      refetchOnWindowFocus: true,
    }
  )

  useEffect(() => {
    if (isFetched && !gameState && sessionId && !hasCheckedSession.current) {
      hasCheckedSession.current = true
      leaveSession()
    }
  }, [isFetched, gameState, sessionId, leaveSession])

  useEffect(() => {
    if (gameState) {
      const updatedAt = new Date(gameState.updatedAt).getTime()
      const newest = newestUpdateRef.current
      if (newest && newest.sessionId === gameState.id && updatedAt < newest.at) {
        return
      }
      newestUpdateRef.current = { sessionId: gameState.id, at: updatedAt }

      const currentPlayerNames = gameState.players.map(p => p.name)
      const previousNames = previousPlayerNamesRef.current

      if (previousNames.length > 0) {
        const myPlayer = gameState.players.find(p => p.id === playerId)
        const newPlayers = currentPlayerNames.filter(
          name => !previousNames.includes(name) && name !== myPlayer?.name
        )
        newPlayers.forEach(name => {
          addNotification(`${name} joined the game`, "success")
        })
      }
      previousPlayerNamesRef.current = currentPlayerNames

      const serverPhase = gameState.phase as GamePhase
      const prevPhase = previousPhaseRef.current
      if (prevPhase && prevPhase !== serverPhase) {
        if (serverPhase === "ended") {
          addNotification("Game over!", "info")
        }
      }
      previousPhaseRef.current = serverPhase

      setPhase(serverPhase)
      setCreatorPlayerId(gameState.creatorPlayerId ?? null)
      setSelectedPois(gameState.selectedPois ?? null)
      setPoiCandidates(gameState.poiCandidates ?? null)
      setPickingPlayerIndex(gameState.pickingPlayerIndex ?? 0)


      const moveKey = gameState.lastMovePlayer && gameState.lastMovePath
        ? `${gameState.lastMovePlayer}:${gameState.currentTurn}:${JSON.stringify(gameState.lastMovePath)}`
        : null
      const movedByThisClient = gameState.lastMovePlayer === useGameStore.getState().localPlayerName
        || (!!gameState.lastMovePlayer?.startsWith("Bot ") && !!playerId && gameState.creatorPlayerId === playerId)
      const isNewRemoteMove = moveKey !== null
        && moveKey !== lastProcessedMoveRef.current
        && !movedByThisClient

      if (moveKey !== null && moveKey !== lastProcessedMoveRef.current) {
        lastProcessedMoveRef.current = moveKey
      }

      const syncState = useGameStore.getState()
      const midTurnName =
        syncState.gameTurnState === GameTurnState.DICE_ROLLED
        && syncState.localPlayerName
        && syncState.localPlayerName === syncState.currentPlayerName
          ? syncState.localPlayerName
          : null

      const players: Player[] = gameState.players.map(p => {
        const localPlayer = localPlayers.find(lp => lp.name === p.name)
        const keepLocal = !!localPlayer && (!!localPlayer.previousPosition || p.name === midTurnName)
        if (keepLocal && localPlayer) {
          return {
            name: p.name,
            iconType: p.iconType,
            position: localPlayer.position,
            previousPosition: localPlayer.previousPosition,
            completedRoute: localPlayer.completedRoute,
            visitedPois: p.visitedPois,
            tokens: p.tokens ?? {},
            hasReturnedToStart: p.hasReturnedToStart,
          }
        }
        const position: [number, number] = p.position

        if (isNewRemoteMove && p.name === gameState.lastMovePlayer && gameState.lastMovePath && gameState.lastMovePath.length > 0) {
          const prevPlayer = localPlayers.find(lp => lp.name === p.name)
          const prevPos: [number, number] = prevPlayer?.position ?? position
          const routeWaypoints: [number, number][] = [
            prevPos,
            ...gameState.lastMovePath.map((key: string) => gridKeyToLatLng(key)),
          ]
          log.info(`GameSync: remote move by "${p.name}" — ${gameState.lastMovePath.length} grid steps`)
          return {
            name: p.name,
            iconType: p.iconType,
            position,
            previousPosition: prevPos,
            completedRoute: routeWaypoints,
            visitedPois: p.visitedPois,
            tokens: p.tokens ?? {},
            hasReturnedToStart: p.hasReturnedToStart,
          }
        }

        return {
          name: p.name,
          iconType: p.iconType,
          position,
          previousPosition: null,
          completedRoute: null,
          visitedPois: p.visitedPois,
          tokens: p.tokens ?? {},
          hasReturnedToStart: p.hasReturnedToStart,
        }
      })

      if (!samePlayers(localPlayers, players)) {
        setPlayers(players)
      }

      if (gameState.deckState) {
        initDecks(gameState.deckState)
      }
      if (gameState.obstructions) {
        setObstructions(gameState.obstructions)
      }
      for (const p of gameState.players) {
        if (p.missedTurns > 0 && useDeckStore.getState().missedTurns[p.name] !== p.missedTurns) {
          setMissedTurns(p.name, p.missedTurns)
        }
      }

      if (gameState.tokenInventory) {
        setTokenInventory(gameState.tokenInventory)
      }

      const serverActivityLog = (gameState.activityLog as ActivityEntry[]) ?? []
      const prevLen = lastActivityLengthRef.current
      if (serverActivityLog.length > prevLen) {
        const newEntries = serverActivityLog.slice(prevLen)
        for (const entry of newEntries) {
          const myPlayer = gameState.players.find(p => p.id === playerId)
          if (entry.playerName !== myPlayer?.name) {
            addNotification(entry.message, "info")
          }
        }
      }
      lastActivityLengthRef.current = serverActivityLog.length
      setActivityLog(serverActivityLog)

      const myPlayer = gameState.players.find(p => p.id === playerId)
      if (myPlayer) {
        setLocalPlayerName(myPlayer.name)
      }

      if (gameState.startLat != null && gameState.startLng != null) {
        setStartPosition([gameState.startLat, gameState.startLng])
      }

      if (gameState.areaSize) {
        setAreaSize(gameState.areaSize)
        if (gameState.startLat != null && gameState.startLng != null) {
          const bounds = areaSizeBounds(gameState.startLat, gameState.startLng, gameState.areaSize)
          setGameBounds(bounds)
          setPathfindingBounds(bounds)
        }
      }

      const localState = useGameStore.getState()
      const serverCurrentPlayer = gameState.players[gameState.currentTurn]
      const pendingServerUpdate = localState.pendingServerUpdate

      if (pendingServerUpdate) {
        pendingTicksRef.current += 1
        const serverName = serverCurrentPlayer?.name ?? null
        const localName = localState.currentPlayerName
        const serverHasDice = gameState.dice1 !== null && gameState.dice2 !== null
        const localRolled = localState.gameTurnState === GameTurnState.DICE_ROLLED
        const localWaitingToRoll = localState.gameTurnState === GameTurnState.ROLL_DICE
        const caughtUp = serverName === localName && ((localRolled && serverHasDice) || (localWaitingToRoll && !serverHasDice))
        if (caughtUp || pendingTicksRef.current >= 8) {
          pendingTicksRef.current = 0
          localState.setPendingServerUpdate(false)
        }
      } else {
        pendingTicksRef.current = 0
        const turnChanged = serverCurrentPlayer && serverCurrentPlayer.name !== localState.currentPlayerName

        if (turnChanged) {
          localState.clearGridSelections()
          localState.setPlayerStartGridKey(null)
        }

        if (serverCurrentPlayer) {
          setCurrentPlayer(serverCurrentPlayer.name)
        }

        const midMove =
          localState.gameTurnState === GameTurnState.DICE_ROLLED
          && localState.diceResult !== null
          && localState.localPlayerName !== null
          && localState.localPlayerName === localState.currentPlayerName
          && serverCurrentPlayer?.name === localState.localPlayerName

        if (!midMove) {
          if (gameState.dice1 !== null && gameState.dice2 !== null) {
            const total = gameState.dice1 + gameState.dice2
            setDiceValues([gameState.dice1, gameState.dice2])
            const freshState = useGameStore.getState()
            if (!freshState.playerStartGridKey) {
              freshState.handleDiceRoll(total)
            } else {
              setDiceResult(total)
              setGameTurnState(GameTurnState.DICE_ROLLED)
            }
          } else if (turnChanged || !localState.diceResult) {
            setDiceResult(null)
            setDiceValues(null)
            setGameTurnState(GameTurnState.ROLL_DICE)
          }
        }
      }

      if (serverPhase === "ended") {
        const winningPlayer = gameState.players.find(p => p.hasReturnedToStart)
        setWinnerName(winningPlayer?.name ?? null)
      }

      const localPlayer = gameState.players.find(p => p.id === playerId)
      if (serverCurrentPlayer && serverCurrentPlayer.name !== localPlayer?.name) {
        setRemotePreviewPath((gameState as Record<string, unknown>).previewPath as string[] | null ?? null)
      } else {
        setRemotePreviewPath(null)
      }
    }
  }, [gameState, playerId, addNotification, setPlayers, setCurrentPlayer, setDiceResult, setGameTurnState, setLocalPlayerName, setAreaSize, setGameBounds, setPhase, setCreatorPlayerId, setSelectedPois, setPoiCandidates, setWinnerName, initDecks, setObstructions, setMissedTurns, setTokenInventory, setActivityLog, setRemotePreviewPath, setStartPosition])

  return null
}
