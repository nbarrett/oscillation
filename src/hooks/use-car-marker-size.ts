"use client"

import { useMemo } from "react"
import { useMap } from "react-leaflet"
import { gridKeyToLatLngs } from "@/lib/grid-polygon"
import { useCarStore } from "@/stores/car-store"
import { useGameStore } from "@/stores/game-store"

export function useCarMarkerSize() {
  const map = useMap()
  const zoom = useGameStore(s => s.mapZoom)
  const start = useGameStore(s => s.race?.start ?? null)
  const preferred = useCarStore(s => s.carSize)
  return useMemo(() => {
    if (!start) return preferred
    const [a, b] = gridKeyToLatLngs(map, start)
    const side = map.project(a, zoom).distanceTo(map.project(b, zoom))
    return Math.min(preferred, Math.max(44, Math.round(side * 1.5)))
  }, [map, start, zoom, preferred])
}
