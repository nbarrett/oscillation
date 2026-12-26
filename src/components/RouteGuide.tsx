"use client"

import { useEffect, useRef } from "react"
import { useGameStore } from "@/stores/game-store"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"
import { useRoutePickups } from "@/hooks/use-route-pickups"
import { pickupMessage, pickupOverview, spokenRoute } from "@/lib/route-pickups"
import { hush, playSounds, speak } from "@/lib/sounds"
import { cn } from "@/lib/cn"
import { PostToken } from "./PostToken"

export default function RouteGuide({ watching, bigScreen = false }: { watching: boolean; bigScreen?: boolean }) {
  const index = useGameStore(s => s.previewPathIndex)
  const revision = useGameStore(s => s.race?.revision ?? null)
  const edge = useGameStore(s => !!s.race?.exits?.[s.previewPathIndex])
  const sounds = usePoiSettingsStore(s => s.sounds)
  const voice = usePoiSettingsStore(s => s.voice)
  const phrasing = usePoiSettingsStore(s => s.phrasing)
  const icons = useCategoryIconSvgs()
  const pickups = useRoutePickups()
  const introduced = useRef<number | null>(null)
  const pickup = pickups[index]
  const message = pickup ? pickupMessage(pickup) : null
  const collects = !!message
  const turn = useGameStore(s => s.currentPlayerName)
  const driver = bigScreen ? turn : null
  const silent = watching && !bigScreen
  const opening = spokenRoute(pickups, index, edge, true, driver, phrasing)
  const verdict = spokenRoute(pickups, index, edge, false, driver, phrasing)

  useEffect(() => {
    if (silent || !verdict) return
    const timer = window.setTimeout(() => {
      if (sounds && collects) playSounds(["chime"])
      if (voice) speak(introduced.current === revision ? verdict : opening ?? verdict)
      introduced.current = revision
    }, 300)
    return () => {
      window.clearTimeout(timer)
      hush()
    }
  }, [silent, index, revision, sounds, voice, collects, opening, verdict])

  if (!pickup || (silent && !collects)) return null
  return (
    <div className={cn("route-guide", collects && "route-guide-collects")}>
      {pickup.tokens.map(category => <PostToken key={category} category={category} held={false} size={38} icon={icons[category]} />)}
      <span className="min-w-0 flex-1">
        {collects && <strong className="block text-sm leading-tight">{message}</strong>}
        <span className="block text-xs">{silent ? null : pickupOverview(pickups, driver)}</span>
      </span>
    </div>
  )
}
