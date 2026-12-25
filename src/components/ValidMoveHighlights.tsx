"use client"

import { useEffect } from "react"
import { useMap } from "react-leaflet"
import L from "leaflet"
import { useGameStore } from "@/stores/game-store"
import { createGridPolygon, gridKeyToCenter, gridKeyToLatLngs } from "@/lib/grid-polygon"
import { obstructionType } from "@/lib/card-decks"
import { landingOptions, spreadBadges } from "@/lib/turn-panel"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { pickupMessage, tokenColours } from "@/lib/route-pickups"
import { useRoutePickups } from "@/hooks/use-route-pickups"
import { TOKEN_HEX } from "@/stores/poi-icons"
import RouteHint from "./RouteHint"
import { colours } from "@/lib/utils"

export default function ValidMoveHighlights({ targets, watching }: { targets: string[]; watching: boolean }) {
  const map = useMap()
  const race = useGameStore(s => s.race)
  const hints = usePoiSettingsStore(s => s.routeHints)
  const index = useGameStore(s => s.previewPathIndex)
  const pickups = useRoutePickups()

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
      const size = Math.round(Math.min(32, Math.max(24, side * 0.7)))
      const entries = [...options].reverse()
      const centres = entries.map(([key]) => map.latLngToLayerPoint(gridKeyToCenter(key)))
      const spots = new Map(spreadBadges(centres, size + 8).map((spot, i) => [entries[i][0], spot]))
      for (const [key, option] of options) {
        const selected = index === option
        const block = race.blocks[option]
        const color = block ? obstructionType(block.color).hex : selected ? colours.osMapsPink : colours.osMapsPurple
        const line = weight + (selected ? 2 : 0)
        const square = createGridPolygon(map, key, color, selected ? 0.4 : 0.23, line, "landing-square")
        if (!square) continue
        L.polygon(square.getLatLngs(), { color: "white", weight: line + weight, fill: false, interactive: false }).addTo(group)
        square.addTo(group)
        const badge = selected ? size + 6 : size
        const centre = gridKeyToCenter(key)
        const spot = spots.get(key)
        const position = spot ? map.layerPointToLatLng(L.point(spot.x, spot.y)) : centre
        if (map.latLngToLayerPoint(centre).distanceTo(map.latLngToLayerPoint(position)) > 2) {
          L.polyline([centre, position], { color, weight: 2, interactive: false }).addTo(group)
        }
        const label = block ? "Block" : race.rides.length ? "Free ride" : "Route"
        const pickup = race.routes.length ? pickups[option] : null
        const gain = pickup ? pickupMessage(pickup) : null
        const dots = pickup ? tokenColours(pickup).map(colour => `<i style="background:${TOKEN_HEX[colour]}"></i>`).join("") : ""
        const title = label + " " + (option + 1) + (selected ? " selected" : "") + (gain ? ". " + gain : "")
        const icon = L.divIcon({
          iconSize: [badge, badge],
          className: "landing-badge" + (selected ? " landing-selected" : "") + (gain ? " landing-pickup" : ""),
          html: "<span>" + (option + 1) + "</span>" + (dots ? "<b>" + dots + "</b>" : ""),
        })
        const marker = L.marker(position, { icon, title, autoPanOnFocus: false, interactive: !watching, keyboard: !watching, zIndexOffset: selected ? 1250 : 1100 })
        marker.addTo(group)
        if (watching) continue
        const select = () => useGameStore.getState().setPreviewPathIndex(option)
        marker.on("click", select)
        marker.on("keydown", event => {
          if (event.originalEvent.key === "Enter" || event.originalEvent.key === " ") {
            event.originalEvent.preventDefault()
            select()
          }
        })
      }
    }
    draw()
    map.on("zoomend", draw)
    return () => {
      map.off("zoomend", draw)
      group.remove()
    }
  }, [map, race, index, targets, watching, pickups])

  if (watching || !hints || !race?.routeHint || race.routes.length < 2 || !targets[0]) return null
  return <RouteHint target={targets[0]} hint={race.routeHint} />
}
