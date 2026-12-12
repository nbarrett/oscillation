"use client"

import { useEffect } from "react"
import { trpc } from "@/lib/trpc/client"
import { useGameStore } from "@/stores/game-store"
import { postKey } from "@/lib/race"
import { POI_CATEGORIES } from "@/lib/poi-categories"
import { log } from "@/lib/utils"

export default function BotTurnPlayer() {
  const race = useGameStore(s => s.race)
  const botDelay = useGameStore(s => s.botDelay)
  const turn = useGameStore(s => s.currentPlayerName)
  const phase = useGameStore(s => s.phase)
  const picked = useGameStore(s => s.selectedPois?.length ?? 0)
  const utils = trpc.useUtils()
  const { mutate: play, isPending } = trpc.game.play.useMutation({
    onSettled: () => utils.game.state.invalidate(),
    onError: error => log.warn("Bot turn failed", error.message),
  })
  const { mutate: pick, isPending: picking } = trpc.game.pickPoi.useMutation({
    onSettled: () => utils.game.state.invalidate(),
  })

  useEffect(() => {
    if (!race || picking || isPending) return
    const timer = window.setTimeout(() => {
      const { players, playerId, sessionId, creatorPlayerId, diceValues, pickingPlayerIndex, selectedPois, poiCandidates } = useGameStore.getState()
      if (!playerId || !sessionId || creatorPlayerId !== playerId) return
      if (phase === "picking" && players[pickingPlayerIndex]?.name.startsWith("Bot ")) {
        const taken = new Set(selectedPois?.map(postKey))
        const choices = (poiCandidates ?? []).filter(p => p.category === POI_CATEGORIES[picked] && !taken.has(postKey(p)))
        const post = choices[Math.floor(Math.random() * choices.length)]
        if (post) pick({ sessionId, playerId, osmId: post.osmId, category: post.category })
      }
      if (phase !== "playing" || !turn?.startsWith("Bot ")) return
      const action = !diceValues ? { kind: "roll" as const }
        : race.blocks.length ? { kind: "block" as const, index: Math.floor(Math.random() * race.blocks.length) }
        : race.rides.length ? { kind: "ride" as const, index: 0 }
        : { kind: "move" as const, index: 0 }
      play({ sessionId, playerId, botName: turn, revision: race.revision, action })
    }, botDelay)
    return () => window.clearTimeout(timer)
  }, [race, turn, phase, botDelay, picked, isPending, picking, play, pick])

  return null
}
