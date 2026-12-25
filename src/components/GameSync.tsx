"use client"

import { useEffect, useRef } from "react"
import { trpc } from "@/lib/trpc/client"
import { useGameStore, GameTurnState, type Player, type GamePhase } from "@/stores/game-store"
import { useNotificationStore } from "@/stores/notification-store"
import { useDeckStore } from "@/stores/deck-store"
import { areaSizeBounds } from "@/lib/area-size"
import { driveCoordinates, gridKeyToLatLng, latLngToGridKey, setPathfindingBounds } from "@/lib/road-data"
import { POI_CATEGORIES } from "@/lib/poi-categories"
import { watchedChoice } from "@/lib/race"

export default function GameSync() {
  const sessionId = useGameStore(s => s.sessionId)
  const playerId = useGameStore(s => s.playerId)
  const latest = useRef(0)
  const lastActivity = useRef<string | null>(null)
  const { data: game } = trpc.game.state.useQuery({ sessionId: sessionId! }, {
    enabled: !!sessionId,
    refetchInterval: () => {
      if (document.hidden) return 12000
      const { currentPlayerName, localPlayerName, phase } = useGameStore.getState()
      return phase === "playing" && currentPlayerName !== localPlayerName ? 950 : 2200
    },
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (!game || game.id !== sessionId || game.updatedAt.getTime() < latest.current) return
    latest.current = game.updatedAt.getTime()
    const local = useGameStore.getState()
    const current = game.players[game.currentTurn]
    const me = game.players.find(p => p.id === playerId)
    const race = game.race
    const changed = local.race?.revision !== race?.revision || current?.name !== local.currentPlayerName
    const drive = race?.drive
    const moved = local.race && drive && JSON.stringify(local.race.drive) !== JSON.stringify(drive)
    const players: Player[] = game.players.map(p => {
      const previous = local.players.find(player => player.name === p.name)
      const continuing = !changed && previous?.completedRoute
      const animate = moved && drive?.player === p.name && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      return {
        name: p.name, iconType: p.iconType, position: p.position, tokens: p.tokens,
        visitedPois: p.visitedPois, hasReturnedToStart: p.hasReturnedToStart,
        previousPosition: animate ? gridKeyToLatLng(drive.start) : continuing ? previous.previousPosition : null,
        completedRoute: animate ? driveCoordinates(drive.start, drive.path) : continuing || null,
      }
    })
    if (lastActivity.current) {
      for (const entry of game.activityLog) {
        if (entry.type !== "drive" && entry.timestamp > lastActivity.current && entry.playerName !== me?.name) {
          useNotificationStore.getState().addNotification(entry.message, "info")
        }
      }
    }
    lastActivity.current = game.activityLog.at(-1)?.timestamp ?? game.updatedAt.toISOString()
    const start: [number, number] | null = game.startLat != null && game.startLng != null ? [game.startLat, game.startLng] : null
    const sameBoard = local.gameBounds && local.areaSize === game.areaSize && local.startPosition?.[0] === start?.[0] && local.startPosition?.[1] === start?.[1]
    const gameBounds = sameBoard ? local.gameBounds : start ? areaSizeBounds(...start, game.areaSize) : null
    setPathfindingBounds(gameBounds)
    const rolled = game.dice1 != null && game.dice2 != null
    useGameStore.setState({
      players, gameBounds, areaSize: game.areaSize, startPosition: sameBoard ? local.startPosition : start,
      phase: game.phase as GamePhase, creatorPlayerId: game.creatorPlayerId,
      currentPlayerName: current?.name ?? null, localPlayerName: me?.name ?? null,
      selectedPois: game.selectedPois, poiCandidates: game.poiCandidates,
      pickingPlayerIndex: game.pickingPlayerIndex,
      activePickingCategory: POI_CATEGORIES[game.selectedPois?.length ?? 0] ?? null,
      tokenInventory: game.tokenInventory, activityLog: game.activityLog,
      winnerName: game.players.find(p => p.hasReturnedToStart)?.name ?? (game.phase === "ended" ? drive?.player ?? game.lastMovePlayer : null),
      gameTurnState: rolled ? GameTurnState.DICE_ROLLED : GameTurnState.ROLL_DICE,
      diceValues: rolled ? [game.dice1!, game.dice2!] : null,
      diceResult: rolled ? race?.remaining ?? 0 : null,
      playerStartGridKey: rolled && current ? latLngToGridKey(...current.position) : null,
      ...(changed ? {
        race, movementPath: [], previewPaths: race?.routes ?? [], previewPathIndex: 0,
        selectedGridSquares: [], cardTrigger: null, pendingServerUpdate: false,
      } : {}),
      ...(race && current?.id !== playerId ? { previewPathIndex: watchedChoice(race, game.previewPath) } : {}),
    })
    useDeckStore.setState({
      obstructions: game.obstructions,
      missedTurns: Object.fromEntries(game.players.map(p => [p.name, p.missedTurns])),
    })
  }, [game, playerId, sessionId])

  return null
}
