"use client"

import Image from "next/image"
import { useEffect } from "react"
import { useGameStore, useCurrentPlayer } from "@/stores/game-store"
import { useDeckStore } from "@/stores/deck-store"
import { carImageForStyle } from "@/stores/car-store"
import { DiceDisplay } from "@/components/ui/dice"
import { cn } from "@/lib/cn"
import { log } from "@/lib/utils"
import PlayerTokens from "./PlayerTokens"
import RouteGuide from "./RouteGuide"

function useWakeLock() {
  useEffect(() => {
    const stayAwake = () => {
      if (!document.hidden) navigator.wakeLock?.request("screen").catch(error => log.debug("Screen may sleep", error))
    }
    stayAwake()
    document.addEventListener("visibilitychange", stayAwake)
    return () => document.removeEventListener("visibilitychange", stayAwake)
  }, [])
}

export default function BigScreenPanel() {
  const players = useGameStore(s => s.players)
  const current = useCurrentPlayer()
  const driving = useGameStore(s => s.players.find(player => player.completedRoute) ?? null)
  const dice = useGameStore(s => s.diceValues)
  const race = useGameStore(s => s.race)
  const index = useGameStore(s => s.previewPathIndex)
  const missed = useDeckStore(s => s.missedTurns)
  useWakeLock()
  if (!race || !current) return null
  const featured = !dice && driving ? driving : current
  const route = race.routes[index]
  const choosing = race.blocks.length ? "Choosing a roadblock" : race.rides.length ? "Choosing a stop"
    : !route ? "Road blocked" : race.routes.length > 1 ? "Looking at route " + (index + 1) + " of " + race.routes.length : "Planning a drive"
  const doing = dice ? choosing : driving ? "On the road" : missed[current.name] ? "Missing a turn" : "Ready to roll"
  return (
    <aside className="big-screen-panel" aria-label="Big screen">
      <div className="flex items-center gap-4">
        <Image width={112} height={64} src={carImageForStyle(featured.iconType)} alt="" className="h-16 w-28 object-contain" />
        <div className="min-w-0" aria-live="polite">
          <h2 className="truncate text-3xl font-black tracking-tight text-primary">{featured.name}{!dice && driving ? " is driving" : "’s go"}</h2>
          <p className="text-lg font-semibold text-muted-foreground">{doing}</p>
        </div>
      </div>
      {dice && (
        <div className="flex items-center justify-center gap-6">
          <DiceDisplay dice1={dice[0]} dice2={dice[1]} isRolling={false} />
          <strong className="text-5xl font-black text-primary">{race.remaining}</strong>
        </div>
      )}
      {dice && route && <RouteGuide watching bigScreen />}
      {!dice && !driving && race.recap && <p className="rounded-2xl bg-primary/8 px-4 py-3 text-lg font-semibold leading-snug">{race.recap.message}</p>}
      <ul className="mt-auto flex flex-col gap-2">
        {players.map(player => (
          <li key={player.name} className={cn("flex flex-col gap-2 rounded-2xl border px-4 py-2.5", player.name === featured.name && "border-primary bg-primary/8 ring-2 ring-primary")}>
            <span className="flex items-center gap-2 text-base font-extrabold">
              <Image width={40} height={24} src={carImageForStyle(player.iconType)} alt="" className="h-6 w-10 object-contain" />
              <span className="truncate">{player.name}</span>
            </span>
            <PlayerTokens player={player} />
          </li>
        ))}
      </ul>
    </aside>
  )
}
