"use client"

import Image from "next/image"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import { Gamepad2, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { trpc } from "@/lib/trpc/client"
import { POI_COLOURS, PUB_ICON_OPTIONS, SPIRE_ICON_OPTIONS, PHONE_ICON_OPTIONS, SCHOOL_ICON_OPTIONS } from "@/stores/poi-icons"
import packageJson from "../../package.json"

interface SplashScreenProps {
  onStart: () => void
}

type LatLng = [number, number]

const MAP_CENTRE: LatLng = [54.3045, -2.1500]
const MAP_ZOOM = 14

const ROUTE: LatLng[] = [
  [54.3036, -2.2050],
  [54.3042, -2.1965],
  [54.3058, -2.1820],
  [54.3071, -2.1650],
  [54.3086, -2.1480],
  [54.3101, -2.1290],
  [54.3108, -2.1120],
  [54.3104, -2.1010],
  [54.3093, -2.0880],
]

const CARS = [
  { name: "You", image: "/cars/porsche-yellow.png", offset: 0.62, speed: 0.018 },
  { name: "Bot Alice", image: "/cars/mini-red.png", offset: 0.34, speed: 0.014 },
  { name: "Bot Bob", image: "/cars/bugatti-blue.png", offset: 0.08, speed: 0.011 },
]

const POIS = [
  { name: "Pub", svg: PUB_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.pub, position: [54.3063, -2.1905] as LatLng, tokens: 3 },
  { name: "Church with spire", svg: SPIRE_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.spire, position: [54.3125, -2.1240] as LatLng, tokens: 2 },
  { name: "Phone box", svg: PHONE_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.phone, position: [54.3070, -2.1035] as LatLng, tokens: 1 },
  { name: "School", svg: SCHOOL_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.school, position: [54.3010, -2.1560] as LatLng, tokens: 2 },
]

const ICON_SIZE = 44

function poiIcon(svg: string, colour: string, tokens: number): L.DivIcon {
  const iconSvg = svg
    .replace(/currentColor/g, colour)
    .replace(/<svg /, `<svg width="${ICON_SIZE}" height="${ICON_SIZE}" `)
  const html = `<div style="position:relative;width:${ICON_SIZE}px;height:${ICON_SIZE}px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.3))">${iconSvg}<div style="position:absolute;top:-4px;right:-4px;background:#2563eb;color:white;border-radius:9999px;min-width:18px;height:18px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;padding:0 3px;border:2px solid white;">${tokens}</div></div>`
  return L.divIcon({ html, className: "", iconSize: [ICON_SIZE, ICON_SIZE], iconAnchor: [ICON_SIZE / 2, ICON_SIZE / 2] })
}

const CAR_WIDTH = 72
const CAR_HEIGHT = Math.round(CAR_WIDTH * 0.65)

function carIcon(name: string, image: string): L.DivIcon {
  const html = `<div class="car-3d-container" style="position:relative;width:${CAR_WIDTH}px;height:${CAR_HEIGHT + 20}px"><div class="bg-primary/95 text-primary-foreground rounded-xl shadow-2xl px-3 py-1.5 text-sm font-bold whitespace-nowrap" style="position:absolute;bottom:${CAR_HEIGHT + 14}px;left:50%;transform:translateX(-50%)">${name}</div><div style="position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:${CAR_WIDTH * 0.8}px;height:8px;background:radial-gradient(ellipse, rgba(0,0,0,0.4) 0%, transparent 70%);border-radius:50%;filter:blur(2px)"></div><div style="position:absolute;bottom:8px;left:0;width:${CAR_WIDTH}px;height:${CAR_HEIGHT}px"><img src="${image}" alt="" style="width:100%;height:100%;object-fit:contain;filter:drop-shadow(2px 4px 3px rgba(0,0,0,0.3))"/></div></div>`
  return L.divIcon({ html, className: "car-3d-icon", iconSize: [CAR_WIDTH, CAR_HEIGHT + 20], iconAnchor: [CAR_WIDTH / 2, CAR_HEIGHT + 10] })
}

function segmentLengths(points: LatLng[]): number[] {
  return points.slice(1).map((point, index) => {
    const previous = points[index]!
    return Math.hypot(point[0] - previous[0], point[1] - previous[1])
  })
}

function pointAlong(points: LatLng[], lengths: number[], fraction: number): LatLng {
  const total = lengths.reduce((sum, length) => sum + length, 0)
  let remaining = fraction * total
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!
    if (remaining <= length) {
      const start = points[index]!
      const end = points[index + 1]!
      const t = length === 0 ? 0 : remaining / length
      return [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]
    }
    remaining -= length
  }
  return points[points.length - 1]!
}

const REDUCED_MOTION_QUERIES = ["(pointer: coarse)", "(prefers-reduced-motion: reduce)"]

function subscribeReducedMotion(onChange: () => void) {
  const lists = REDUCED_MOTION_QUERIES.map((query) => window.matchMedia(query))
  lists.forEach((list) => list.addEventListener("change", onChange))
  return () => lists.forEach((list) => list.removeEventListener("change", onChange))
}

function reducedMotionSnapshot() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return REDUCED_MOTION_QUERIES.some((query) => window.matchMedia(query).matches) || Boolean(connection?.saveData)
}

function useReducedMotion() {
  return useSyncExternalStore(subscribeReducedMotion, reducedMotionSnapshot, () => false)
}

function SplashMap({ apiKey, animate }: { apiKey: string; animate: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!containerRef.current) return

    const map = L.map(containerRef.current, {
      center: MAP_CENTRE,
      zoom: MAP_ZOOM,
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      touchZoom: false,
    })

    L.tileLayer(`https://api.os.uk/maps/raster/v1/zxy/Outdoor_3857/{z}/{x}/{y}.png?key=${apiKey}`, {
      maxZoom: 20,
      keepBuffer: 4,
    }).addTo(map)

    L.polyline(ROUTE, { color: "#3b2f8f", weight: 9, opacity: 0.35, lineCap: "round", lineJoin: "round" }).addTo(map)
    L.polyline(ROUTE, { color: "#ffffff", weight: 4, dashArray: "10 8", opacity: 0.95, lineCap: "round", lineJoin: "round" }).addTo(map)

    POIS.forEach((poi) => {
      L.marker(poi.position, { icon: poiIcon(poi.svg, poi.colour, poi.tokens), interactive: false }).addTo(map)
    })

    const lengths = segmentLengths(ROUTE)
    const carMarkers = CARS.map((car) =>
      L.marker(pointAlong(ROUTE, lengths, car.offset), {
        icon: carIcon(car.name, car.image),
        interactive: false,
        zIndexOffset: 1000,
      }).addTo(map),
    )

    let frame = 0
    const started = performance.now()

    const tick = (now: number) => {
      const seconds = (now - started) / 1000
      CARS.forEach((car, index) => {
        const raw = (car.offset + seconds * car.speed) % 2
        const fraction = raw > 1 ? 2 - raw : raw
        carMarkers[index]!.setLatLng(pointAlong(ROUTE, lengths, fraction))
      })
      frame = window.requestAnimationFrame(tick)
    }

    if (animate) {
      frame = window.requestAnimationFrame(tick)
    }

    return () => {
      window.cancelAnimationFrame(frame)
      map.remove()
    }
  }, [apiKey, animate])

  return <div ref={containerRef} className="absolute inset-0 z-0 bg-[#f4f1e8]" />
}

function MapKey() {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
      {POIS.map((poi) => (
        <div key={poi.name} className="flex items-center gap-2 text-sm text-muted-foreground">
          <span
            className="h-6 w-6 shrink-0"
            dangerouslySetInnerHTML={{
              __html: poi.svg.replace(/currentColor/g, poi.colour).replace(/<svg /, "<svg width=\"24\" height=\"24\" "),
            }}
          />
          {poi.name}
        </div>
      ))}
    </div>
  )
}

export default function SplashScreen({ onStart }: SplashScreenProps) {
  const [entered, setEntered] = useState(false)
  const reducedMotion = useReducedMotion()
  const { data: tokenData } = trpc.token.getRawToken.useQuery()
  const apiKey = tokenData?.access_token ?? null

  useEffect(() => {
    const id = window.setTimeout(() => setEntered(true), 150)
    return () => window.clearTimeout(id)
  }, [])

  const fadeInUp = (delay: number): React.CSSProperties => ({
    opacity: entered ? 1 : 0,
    transform: entered ? "translateY(0)" : "translateY(16px)",
    transition: `opacity 0.6s ease-out ${delay}s, transform 0.6s ease-out ${delay}s`,
  })

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-background text-foreground">
      {apiKey ? (
        <SplashMap apiKey={apiKey} animate={!reducedMotion} />
      ) : (
        <div className="absolute inset-0 z-0 bg-[url('/map-preview.png')] bg-repeat" />
      )}

      <div className="pointer-events-none absolute inset-0 z-10 bg-linear-to-r from-background/85 via-background/30 to-transparent" />

      <div className="relative z-20 flex min-h-dvh flex-col">
        <header className="border-b bg-background/95 backdrop-blur-sm">
          <div className="flex h-14 items-center justify-between px-4">
            <div className="flex items-center gap-3">
              <a href="https://labs.os.uk" target="_blank" rel="noopener noreferrer" className="shrink-0">
                <Image width={96} height={32} src="https://labs.os.uk/static/media/os-logo.svg" alt="Ordnance Survey" className="h-8 w-auto" />
              </a>
              <div className="flex items-center gap-2">
                <Gamepad2 className="h-6 w-6 text-primary" />
                <span className="text-xl font-bold tracking-tight text-primary">Oscillation</span>
              </div>
              <span className="text-xs text-muted-foreground">v{packageJson.version}</span>
            </div>
          </div>
        </header>

        <main className="flex flex-1 items-center px-4 py-8 sm:px-10">
          <div style={fadeInUp(0)} className="w-full max-w-md rounded-xl border bg-card text-card-foreground shadow-xl">
            <div className="flex flex-col gap-5 p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <div className="h-10 w-20 rounded bg-white p-1 shadow-md">
                  <Image width={120} height={40} src="https://labs.os.uk/static/media/os-logo.svg" alt="Ordnance Survey" className="h-full w-full object-contain" />
                </div>
                <div className="flex items-center gap-2">
                  <Gamepad2 className="h-9 w-9 text-primary" />
                  <h1 className="text-3xl font-bold tracking-tight text-primary">Oscillation</h1>
                </div>
              </div>

              <p className="text-base text-muted-foreground">Every OS map is a game waiting to be played</p>

              <p className="text-sm leading-6">
                Roll the dice and drive the A and B roads of a real Ordnance Survey map. Pick your posts, race your rivals
                to them, and collect a token from each before anyone else.
              </p>

              <div style={fadeInUp(0.1)} className="rounded-lg border bg-muted/40 p-4">
                <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Map key</div>
                <MapKey />
              </div>

              <div style={fadeInUp(0.2)}>
                <Button size="lg" className="w-full gap-2" onClick={onStart}>
                  <Play className="h-4 w-4" />
                  Start game
                </Button>
              </div>
            </div>
          </div>
        </main>

        <footer className="border-t bg-background/95 px-4 py-2 text-xs text-muted-foreground backdrop-blur-sm">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span>© Ordnance Survey Crown copyright and database rights. OS Maps API.</span>
            <span>In memory of Kerry Barrett.</span>
          </div>
        </footer>
      </div>
    </div>
  )
}
