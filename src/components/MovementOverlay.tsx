"use client"

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { useMap } from "react-leaflet"
import { ChevronDown, GripVertical, LocateFixed, Minus } from "lucide-react"
import { useGameStore } from "@/stores/game-store"
import { useCarMarkerSize } from "@/hooks/use-car-marker-size"
import { useChatStore } from "@/stores/chat-store"
import { gridKeyToCenter } from "@/lib/grid-polygon"
import { nearestRoadPosition } from "@/lib/road-data"
import { turnPanelPosition, type Point } from "@/lib/turn-panel"
import { Button } from "@/components/ui/button"

interface MovementOverlayProps {
  status: string
  detail: string | null
  onCycle: ((direction: 1 | -1) => void) | null
  children: ReactNode
}

export default function MovementOverlay({ status, detail, onCycle, children }: MovementOverlayProps) {
  const map = useMap()
  const host = map.getContainer().parentElement
  const panel = useRef<HTMLElement>(null)
  const drag = useRef<Point | null>(null)
  const lastWheel = useRef(0)
  const [manual, setManual] = useState<Point | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const player = useGameStore(s => s.players.find(p => p.completedRoute && p.name !== s.localPlayerName) ?? s.players.find(p => p.name === s.currentPlayerName))
  const carSize = useCarMarkerSize()
  const chatOpen = useChatStore(s => s.isOpen)
  const me = useGameStore(s => s.localPlayerName)
  const race = useGameStore(s => s.race)
  const ready = useGameStore(s => s.roadDataStatus === "loaded")
  const lat = player?.position[0] ?? null
  const lng = player?.position[1] ?? null

  const parked = useMemo(() => {
    const position = lat !== null && lng !== null ? [lat, lng] as [number, number] : null
    return position && ready ? nearestRoadPosition(...position) ?? position : position
  }, [lat, lng, ready])
  const route = useMemo(() => {
    const keys = race ? [...race.routes.flat(), ...race.rides, ...race.blocks.map(b => b.gridKey)] : []
    return Array.from(new Set(keys), gridKeyToCenter)
  }, [race])

  useLayoutEffect(() => {
    const element = panel.current
    if (!element || !host) return
    const chat = host.parentElement?.querySelector("[data-game-chat]")
    const update = () => {
      if (!map.getPane("mapPane")?.isConnected) return
      const bounds = host.getBoundingClientRect()
      const box = chat?.getBoundingClientRect()
      const { x, y } = turnPanelPosition({
        map: { width: bounds.width, height: bounds.height, top: bounds.top < 6 ? 64 : 8 },
        panel: { width: element.offsetWidth, height: element.offsetHeight },
        car: parked ? map.latLngToContainerPoint(parked) : { x: bounds.width / 2, y: bounds.height / 2 },
        carSize,
        route: manual ? [] : route.map(point => map.latLngToContainerPoint(point)),
        chat: box ? { x: box.left - bounds.left - 10, y: box.top - bounds.top - 10, width: box.width + 20, height: box.height + 20 } : null,
        manual,
      })
      element.style.left = x + "px"
      element.style.top = y + "px"
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    observer.observe(host)
    if (chat) observer.observe(chat)
    map.on("moveend zoomend resize", update)
    update()
    return () => {
      observer.disconnect()
      map.off("moveend zoomend resize", update)
    }
  }, [host, map, parked, carSize, route, manual, chatOpen])

  if (!host) return null

  return createPortal(
    <section ref={panel} className="turn-panel" aria-label="Turn controls"
      onWheel={event => {
        if (!onCycle || collapsed || event.ctrlKey || event.metaKey || document.querySelector("[role=dialog]")) return
        const amount = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
        if (!amount || (event.deltaMode === 0 && Math.abs(amount) < 3) || event.timeStamp - lastWheel.current < 160) return
        lastWheel.current = event.timeStamp
        onCycle(amount > 0 ? 1 : -1)
      }}>
      <div className="turn-heading">
        <button type="button" className="turn-grip" aria-label="Move turn controls"
          title="Drag to move or use the arrow keys. Double-click to reset."
          onPointerDown={event => {
            const element = panel.current
            if (!element || event.button !== 0 || !event.isPrimary) return
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { x: event.clientX - element.offsetLeft, y: event.clientY - element.offsetTop }
          }}
          onPointerMove={event => {
            if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
            setManual({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y })
          }}
          onLostPointerCapture={() => { drag.current = null }}
          onDoubleClick={() => setManual(null)}
          onKeyDown={event => {
            const element = panel.current
            if (!element) return
            if (event.key === "Enter" || event.key === " ") setManual(null)
            if (!event.key.startsWith("Arrow")) return
            event.preventDefault()
            const dx = event.key === "ArrowLeft" ? -16 : event.key === "ArrowRight" ? 16 : 0
            const dy = event.key === "ArrowUp" ? -16 : event.key === "ArrowDown" ? 16 : 0
            setManual({ x: element.offsetLeft + dx, y: element.offsetTop + dy })
          }}>
          <GripVertical className="shrink-0 text-muted-foreground" size={17} />
          <span className="min-w-0 truncate" aria-live="polite">
            <strong>{status}</strong>
            {detail && !collapsed && <span className="ml-2 text-xs text-muted-foreground">{detail}</span>}
          </span>
        </button>
        {!collapsed && (
          <Button size="icon" variant="ghost" aria-label="Find my car" title="Find my car" onClick={() => {
            setManual(null)
            useGameStore.getState().setPlayerZoomRequest(me)
          }}><LocateFixed size={17} /></Button>
        )}
        <Button size="icon" variant="ghost" aria-label={collapsed ? "Expand turn controls" : "Minimise turn controls"}
          aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <ChevronDown size={18} /> : <Minus size={17} />}
        </Button>
      </div>
      <div hidden={collapsed}>{children}</div>
    </section>,
    host
  )
}
