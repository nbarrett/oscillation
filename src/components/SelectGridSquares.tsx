"use client"

import { useEffect, useMemo, useRef } from "react"
import { useMap } from "react-leaflet"
import L from "leaflet"
import { trpc } from "@/lib/trpc/client"
import { useGameStore } from "@/stores/game-store"
import { createGridPolygon, gridKeyToCenter, gridKeyToLatLngs } from "@/lib/grid-polygon"
import { latLngToGridKey, driveCoordinates } from "@/lib/road-data"
import ValidMoveHighlights from "./ValidMoveHighlights"
import { colours } from "@/lib/utils"
import DiceRoller from "./DiceRoller"

export default function SelectGridSquares() {
  const map = useMap()
  const playing = useGameStore(s => s.phase === "playing")
  const race = useGameStore(s => s.race)
  const index = useGameStore(s => s.previewPathIndex)
  const start = useGameStore(s => s.playerStartGridKey)
  const local = useGameStore(s => s.localPlayerName === s.currentPlayerName)
  const sessionId = useGameStore(s => s.sessionId)
  const show = useGameStore(s => s.showPreviewPaths)
  const showAll = useGameStore(s => s.showAllRoutes)
  const remote = useGameStore(s => s.remotePreviewPath)
  const roadStatus = useGameStore(s => s.roadDataStatus)
  const lastFit = useRef("")
  const targets = useMemo(() => {
    if (!race) return []
    if (race.blocks.length) return race.blocks.map(block => block.gridKey)
    if (race.rides.length) return race.rides
    return race.routes.map(path => path[path.length - 1])
  }, [race])
  const { mutate: broadcast } = trpc.game.updatePreviewPath.useMutation()

  useEffect(() => {
    if (!race || !start || !sessionId || !local || !race.routes[index]) return
    const timer = window.setTimeout(() => broadcast({ sessionId, path: race.routes[index] }), 400)
    return () => window.clearTimeout(timer)
  }, [race, index, local, sessionId, start, broadcast])

  useEffect(() => {
    if (!race || !map.getPane("mapPane")) return
    const group = L.layerGroup().addTo(map)
    for (const [key, label, color] of [[race.start, "Start", "#087f58"], [race.finish, "Finish", "#d71935"]]) {
      const icon = L.divIcon({
        className: "race-flag",
        html: `<span style="background:${color}">${label}</span>`,
        iconSize: [50, 44], iconAnchor: [4, 44],
      })
      L.marker(gridKeyToCenter(key), { icon, interactive: false }).addTo(group)
    }
    return () => { group.remove() }
  }, [race, map])

  useEffect(() => {
    if (!race || !start || !map.getPane("mapPane")) return
    const group = L.layerGroup().addTo(map)
    const { routes } = race
    if (local && show && showAll) {
      routes.forEach((path, i) => {
        if (i !== index) L.polyline(driveCoordinates(start, path), { color: colours.osMapsPurple, opacity: 0.5, weight: 3, interactive: false }).addTo(group)
      })
    }
    const path = local ? routes[index] : remote
    if ((show || !local) && path?.length) {
      const color = local ? colours.osOrange : colours.remotePreview
      const route = driveCoordinates(start, path)
      for (const key of path.slice(0, -1)) createGridPolygon(map, key, colours.osMapsPurple, 0.12, 1)?.addTo(group)
      L.polyline(route, { color: "white", opacity: 0.9, weight: 7, interactive: false }).addTo(group)
      L.polyline(route, { color, weight: 4, interactive: false }).addTo(group)
    }
    const fit = () => {
      const focus = routes.length ? [...new Set(routes.flat())] : targets
      if (!focus.length) return
      const size = map.getSize()
      const portrait = size.x < 540 && size.y > 520
      map.fitBounds(L.latLngBounds([start, ...focus].flatMap(key => gridKeyToLatLngs(map, key))), {
        paddingTopLeft: [24, portrait ? 224 : 66],
        paddingBottomRight: [24, portrait ? 76 : 46],
        maxZoom: map.options.crs?.code === "EPSG:27700" ? 7 : 13, animate: false,
      })
    }
    const view = [sessionId, race.revision].join("/")
    if (targets.length && lastFit.current !== view) {
      lastFit.current = view
      fit()
    }
    map.on("resize", fit)
    const select = (e: L.LeafletMouseEvent) => {
      if (!local) return
      const key = latLngToGridKey(e.latlng.lat, e.latlng.lng)
      const next = targets[index] === key ? index : targets.indexOf(key)
      if (next >= 0) useGameStore.getState().setPreviewPathIndex(next)
    }
    const cycle = (e: KeyboardEvent) => {
      if (!local || targets.length < 2 || e.altKey || e.ctrlKey || e.metaKey || document.querySelector("[role=dialog]")) return
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable], [data-game-chat], .turn-grip")) return
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
      e.preventDefault()
      e.stopPropagation()
      useGameStore.getState().cyclePreviewPath(e.key === "ArrowLeft" ? -1 : 1)
    }
    map.on("click", select)
    window.addEventListener("keydown", cycle, true)
    return () => {
      group.remove()
      map.off("resize", fit)
      map.off("click", select)
      window.removeEventListener("keydown", cycle, true)
    }
  }, [map, race, start, index, local, show, showAll, remote, roadStatus, sessionId, targets])

  return playing ? (
    <>
      {local && start && <ValidMoveHighlights targets={targets} />}
      <DiceRoller />
    </>
  ) : null
}
