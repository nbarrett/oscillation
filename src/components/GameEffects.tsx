"use client"

import { useEffect, useState, type CSSProperties } from "react"
import { useGameStore } from "@/stores/game-store"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { POI_COLOURS } from "@/stores/poi-icons"
import { POI_CATEGORIES } from "@/lib/poi-categories"
import { postKey, type Drive } from "@/lib/race"
import { playSounds, unlockSounds, type SoundName } from "@/lib/sounds"

interface Arrival {
  drive: Drive
  collected: boolean
}

const GLITTER_COLOURS = [...Object.values(POI_COLOURS), "#ffd54a", "#ffffff"]
const GLITTER_MS = 2200

function glitterPieces() {
  return Array.from({ length: 90 }, (_, i) => {
    const angle = Math.random() * Math.PI * 2
    const reach = 12 + Math.random() * 36
    return {
      "--glitter-x": Math.cos(angle) * reach + "vmax",
      "--glitter-y": Math.sin(angle) * reach * 0.7 - 8 + "vmax",
      "--glitter-turn": Math.round(Math.random() * 1080) + "deg",
      animationDelay: Math.random() * 180 + "ms",
      backgroundColor: GLITTER_COLOURS[i % GLITTER_COLOURS.length],
      width: 5 + Math.random() * 6 + "px",
      height: 5 + Math.random() * 9 + "px",
    } as CSSProperties
  })
}

function play(names: SoundName[]) {
  if (usePoiSettingsStore.getState().sounds) playSounds(names)
}

export default function GameEffects() {
  const [glitter, setGlitter] = useState<CSSProperties[]>([])

  useEffect(() => {
    window.addEventListener("pointerdown", unlockSounds, true)
    window.addEventListener("keydown", unlockSounds, true)
    return () => {
      window.removeEventListener("pointerdown", unlockSounds, true)
      window.removeEventListener("keydown", unlockSounds, true)
    }
  }, [])

  useEffect(() => {
    let arrival: Arrival | null = null
    let timer: ReturnType<typeof setTimeout> | null = null

    function celebrate({ drive, collected }: Arrival) {
      const squares = new Set(drive.path)
      const pois = useGameStore.getState().selectedPois ?? []
      const places = POI_CATEGORIES.filter(category => pois.some(poi => poi.category === category && squares.has(postKey(poi))))
      play(collected ? [...places, "cheer"] : places)
      if (!collected || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
      setGlitter(glitterPieces())
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => setGlitter([]), GLITTER_MS + 200)
    }

    const unsubscribe = useGameStore.subscribe((state, previous) => {
      const drive = state.race?.drive
      if (state.sessionId !== previous.sessionId) {
        arrival = null
        return
      }
      if (previous.race && drive && state.race !== previous.race && JSON.stringify(drive) !== JSON.stringify(previous.race.drive)) {
        const latest = previous.activityLog.at(-1)?.timestamp ?? ""
        const collected = state.activityLog.some(entry => entry.type === "token_collected" && entry.playerName === drive.player && entry.timestamp > latest)
        arrival = { drive, collected }
        play(["drive"])
      }
      if (arrival && !state.players.find(player => player.name === arrival?.drive.player)?.completedRoute) {
        const arrived = arrival
        arrival = null
        celebrate(arrived)
      }
    })
    return () => {
      unsubscribe()
      if (timer) clearTimeout(timer)
    }
  }, [])

  if (!glitter.length) return null
  return (
    <div aria-hidden="true" className="glitter">
      {glitter.map((style, i) => <span key={i} style={style} />)}
    </div>
  )
}
