"use client"

import { useEffect } from "react"
import { useMap } from "react-leaflet"
import L from "leaflet"
import { bngBoxFromBounds } from "@/lib/road-data"
import { bngToLatLng } from "@/lib/grid-polygon"
import { colours } from "@/lib/utils"
import { useGameStore } from "@/stores/game-store"

export default function GridOverlay() {
  const map = useMap()
  const bounds = useGameStore(s => s.gameBounds)
  useEffect(() => {
    if (!bounds) return
    const group = L.layerGroup().addTo(map)
    const { minE, maxE, minN, maxN } = bngBoxFromBounds(bounds)
    const line = (x: number, y: number, u: number, v: number) => {
      L.polyline([bngToLatLng(x, y), bngToLatLng(u, v)], {
        color: colours.osMapsPurple, weight: 1, opacity: 0.28, interactive: false,
      }).addTo(group)
    }
    for (let x = minE + 500; x < maxE; x += 1000) line(x, minN - 500, x, maxN + 500)
    for (let y = minN + 500; y < maxN; y += 1000) line(minE - 500, y, maxE + 500, y)
    return () => { group.remove() }
  }, [map, bounds])
  return null
}
