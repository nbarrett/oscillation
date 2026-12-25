"use client"

import { useEffect } from "react"
import { useMap } from "react-leaflet"
import L from "leaflet"
import { isGridOutsideBounds, latLngToGridKey, motorwayJunctions, railwayStations, roadLines, type RoadSegment } from "@/lib/road-data"
import { useGameStore } from "@/stores/game-store"

const PANE = "map-highlights"

const ROAD_STYLES: Record<RoadSegment["type"], { color: string; scale: number }> = {
  B: { color: "#f59a3c", scale: 0.8 },
  A: { color: "#e5487f", scale: 1 },
  M: { color: "#4a9be0", scale: 1.2 },
}

const ROAD_TYPES: RoadSegment["type"][] = ["B", "A", "M"]

export default function MapHighlights() {
  const map = useMap()
  const bounds = useGameStore(s => s.gameBounds)
  const ready = useGameStore(s => s.roadDataStatus === "loaded")

  const choosing = useGameStore(s => !!s.diceValues && !!s.race?.routes.length)

  useEffect(() => {
    const pane = map.getPane(PANE) ?? map.createPane(PANE)
    pane.style.opacity = choosing ? "0.4" : "1"
  }, [map, choosing])

  useEffect(() => {
    if (!ready) return
    const pane = map.getPane(PANE) ?? map.createPane(PANE)
    pane.style.zIndex = "250"
    pane.style.pointerEvents = "none"
    pane.style.mixBlendMode = "multiply"
    const renderer = L.canvas({ pane: PANE })
    const weight = (type: RoadSegment["type"]) => Math.max(1.5, Math.min(9, (map.getZoom() - 3) * 2)) * ROAD_STYLES[type].scale
    const layers = ROAD_TYPES.map(type => ({
      type,
      line: L.polyline(roadLines(type), {
        pane: PANE, renderer, interactive: false, color: ROAD_STYLES[type].color, weight: weight(type), opacity: 0.8,
      }).addTo(map),
    }))
    const stops = L.layerGroup([
      ...railwayStations().map(({ lat, lng, name }) => ({ lat, lng, label: name ?? "Railway station", color: "#d3222a" })),
      ...motorwayJunctions().map(({ lat, lng, ref }) => ({ lat, lng, label: ref ? "Junction " + ref : "Motorway junction", color: "#1f6fb5" })),
    ].filter(({ lat, lng }) => !isGridOutsideBounds(latLngToGridKey(lat, lng), bounds))
      .map(({ lat, lng, label, color }) => L.circleMarker([lat, lng], { radius: 6, color: "white", weight: 2, fillColor: color, fillOpacity: 1 })
        .bindTooltip(label, { direction: "top", offset: [0, -6], className: "poi-tooltip" })))
      .addTo(map)
    const resize = () => layers.forEach(({ type, line }) => line.setStyle({ weight: weight(type) }))
    map.on("zoomend", resize)
    return () => {
      map.off("zoomend", resize)
      layers.forEach(({ line }) => line.remove())
      stops.remove()
      renderer.remove()
    }
  }, [map, ready, bounds])

  return null
}
