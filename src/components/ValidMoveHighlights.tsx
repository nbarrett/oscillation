"use client"

import { useEffect } from "react"
import { useMap } from "react-leaflet"
import L from "leaflet"
import { useGameStore } from "@/stores/game-store"
import { createGridPolygon, gridKeyToCenter, gridKeyToLatLngs } from "@/lib/grid-polygon"
import { obstructionType } from "@/lib/card-decks"
import { landingOptions } from "@/lib/turn-panel"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import RouteHint from "./RouteHint"
import { colours } from "@/lib/utils"

export default function ValidMoveHighlights({ targets }: { targets: string[] }) {
  const map = useMap()
  const race = useGameStore(s => s.race)
  const hints = usePoiSettingsStore(s => s.routeHints)
  const index = useGameStore(s => s.previewPathIndex)

  useEffect(() => {
    if (!race || !targets.length || !map.getPane("mapPane")) return
    const group = L.layerGroup().addTo(map)
    const options = landingOptions(targets, index)
    const [a, b] = gridKeyToLatLngs(map, targets[0])
    const draw = () => {
      if (!map.getPane("mapPane")) return
      group.clearLayers()
      const side = map.latLngToLayerPoint(a).distanceTo(map.latLngToLayerPoint(b))
      const weight = side < 36 ? 2 : 4
      for (const [key, option] of options) {
        const selected = index === option
        const block = race.blocks[option]
        const color = block ? obstructionType(block.color).hex : selected ? colours.osMapsPink : colours.osMapsPurple
        const line = weight + (selected ? 2 : 0)
        const square = createGridPolygon(map, key, color, selected ? 0.4 : 0.23, line, "landing-square")
        if (!square) continue
        L.polygon(square.getLatLngs(), { color: "white", weight: line + weight, fill: false, interactive: false }).addTo(group)
        square.addTo(group)
        if (side < 21 && !selected) continue
        const size = Math.round(Math.min(selected ? 40 : 32, Math.max(18, side * 0.7)))
        const label = block ? "Block" : race.rides.length ? "Free ride" : "Route"
        const title = label + " " + (option + 1) + (selected ? " selected" : "")
        const icon = L.divIcon({
          iconSize: [size, size],
          className: selected ? "landing-badge landing-selected" : "landing-badge",
          html: "<span>" + (option + 1) + "</span>",
        })
        const marker = L.marker(gridKeyToCenter(key), { icon, title, autoPanOnFocus: false, zIndexOffset: selected ? 1250 : 1100 })
        const select = () => useGameStore.getState().setPreviewPathIndex(option)
        marker.on("click", select)
        marker.on("keydown", event => {
          if (event.originalEvent.key === "Enter" || event.originalEvent.key === " ") {
            event.originalEvent.preventDefault()
            select()
          }
        })
        marker.addTo(group)
      }
    }
    draw()
    map.on("zoomend", draw)
    return () => {
      map.off("zoomend", draw)
      group.remove()
    }
  }, [map, race, index, targets])

  if (!hints || !race?.routeHint || race.routes.length < 2 || !targets[0]) return null
  return <RouteHint target={targets[0]} hint={race.routeHint} />
}
