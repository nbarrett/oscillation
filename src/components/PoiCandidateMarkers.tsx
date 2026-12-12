"use client"

import { useEffect, useRef } from "react"
import { useMap } from "react-leaflet"
import L from "leaflet"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"
import { type PoiCategory, POST_NAMES } from "@/lib/poi-categories"
import { colouredSvg, POI_COLOURS } from "@/stores/poi-icons"
import { usePostChoices } from "./PoiPicker"

export default function PoiCandidateMarkers() {
  const map = useMap()
  const icons = useCategoryIconSvgs()
  const { available, selected, category, mine, pick } = usePostChoices()
  const fitted = useRef<string | null>(null)
  useEffect(() => {
    const layer = L.layerGroup().addTo(map)
    if (category !== fitted.current && available.length) {
      map.fitBounds(available.map(p => [p.lat, p.lng]), {
        padding: [44, 54], maxZoom: map.options.crs?.code === "EPSG:27700" ? 7 : 14, animate: false,
      })
      fitted.current = category
    }
    for (const candidate of [...(selected ?? []), ...available]) {
      const type = candidate.category as PoiCategory
      const active = type === category
      const color = POI_COLOURS[type]
      const size = active ? 42 : 28
      const svg = colouredSvg(icons[type], color, size * 0.72)
      const icon = L.divIcon({
        className: "poi-candidate-icon",
        html: `<div style="width:100%;height:100%;display:grid;place-items:center;background:white;border:3px solid ${color};border-radius:50%;box-shadow:0 3px 6px #0004">${svg}</div>`,
        iconSize: [size, size],
      })
      const marker = L.marker([candidate.lat, candidate.lng], {
        icon, interactive: active, keyboard: active, zIndexOffset: active ? 900 : 0,
        title: candidate.name ?? POST_NAMES[type],
      }).addTo(layer)
      if (active && mine) marker.on("click", () => pick(candidate))
    }
    return () => { layer.remove() }
  }, [map, icons, category, available, selected, pick, mine])
  return null
}
