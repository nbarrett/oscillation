"use client"

import Image from "next/image"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import L from "leaflet"
import proj4 from "proj4"
import "leaflet/dist/leaflet.css"
import { Gamepad2, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { trpc } from "@/lib/trpc/client"
import { colours } from "@/lib/utils"
import { POI_COLOURS, PUB_ICON_OPTIONS, SPIRE_ICON_OPTIONS, PHONE_ICON_OPTIONS, SCHOOL_ICON_OPTIONS } from "@/stores/poi-icons"
import packageJson from "../../package.json"

interface SplashScreenProps {
  onStart: () => void
}

type LatLng = [number, number]

const BNG = "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs"

const ROUTE: LatLng[] = [
  [54.3053, -2.20454], [54.30486, -2.20385], [54.30439, -2.20337], [54.30413, -2.20288], [54.30419, -2.19992],
  [54.30376, -2.19635], [54.30388, -2.19608], [54.30386, -2.19574], [54.30362, -2.19494], [54.30381, -2.19366],
  [54.30333, -2.1911], [54.30284, -2.18925], [54.30265, -2.18744], [54.3027, -2.18374], [54.30256, -2.18239],
  [54.30252, -2.1797], [54.30263, -2.17532], [54.30243, -2.17277], [54.30262, -2.16815], [54.30261, -2.16569],
  [54.30241, -2.16498], [54.30212, -2.1645], [54.30208, -2.16412], [54.30224, -2.16286], [54.30265, -2.15745],
  [54.30242, -2.15384], [54.30209, -2.15086], [54.30207, -2.14749], [54.30217, -2.1456], [54.30239, -2.14291],
  [54.30313, -2.13996], [54.30341, -2.13801], [54.30377, -2.13382], [54.30611, -2.12442], [54.30762, -2.11759],
  [54.30772, -2.1165], [54.30769, -2.11558], [54.30737, -2.11307], [54.30751, -2.11156], [54.30816, -2.10946],
  [54.3084, -2.10778], [54.30842, -2.10383], [54.30662, -2.10251], [54.30656, -2.10159], [54.30592, -2.10049],
  [54.30547, -2.10022], [54.30529, -2.09975], [54.30514, -2.0961], [54.30518, -2.09504], [54.30559, -2.0929],
]

const CARS = [
  { name: "You", image: "/cars/porsche-yellow.png", startSquare: 2, nudge: [0, 0] as [number, number] },
  { name: "Bot Alice", image: "/cars/mini-red.png", startSquare: 1, nudge: [-14, -10] as [number, number] },
  { name: "Bot Bob", image: "/cars/bugatti-blue.png", startSquare: 0, nudge: [14, 10] as [number, number] },
]

const ROLLS: [number, number][] = [[1, 2], [1, 1], [2, 1], [1, 1], [1, 2], [2, 2], [1, 1], [2, 1], [1, 2], [1, 1], [2, 1], [1, 1]]

const POIS = [
  { name: "Pub", svg: PUB_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.pub, position: [54.3057, -2.1960] as LatLng, tokens: 3 },
  { name: "Church with spire", svg: SPIRE_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.spire, position: [54.3002, -2.1520] as LatLng, tokens: 2 },
  { name: "Phone box", svg: PHONE_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.phone, position: [54.3101, -2.1060] as LatLng, tokens: 1 },
  { name: "School", svg: SCHOOL_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.school, position: [54.3036, -2.0985] as LatLng, tokens: 2 },
]

const ICON_SIZE = 44

function poiIcon(svg: string, colour: string, tokens: number): L.DivIcon {
  const iconSvg = svg
    .replace(/currentColor/g, colour)
    .replace(/<svg /, `<svg width="${ICON_SIZE}" height="${ICON_SIZE}" `)
  const html = `<div style="position:relative;width:${ICON_SIZE}px;height:${ICON_SIZE}px;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.3))">${iconSvg}<div style="position:absolute;top:-4px;right:-4px;background:#2563eb;color:white;border-radius:9999px;min-width:18px;height:18px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;padding:0 3px;border:2px solid white;">${tokens}</div></div>`
  return L.divIcon({ html, className: "", iconSize: [ICON_SIZE, ICON_SIZE], iconAnchor: [ICON_SIZE / 2, ICON_SIZE / 2] })
}

const CAR_WIDTH = 64
const CAR_HEIGHT = Math.round(CAR_WIDTH * 0.65)

function carIcon(label: string, image: string, active: boolean, nudge: [number, number]): L.DivIcon {
  const lift = active ? -6 : -2
  const shadow = active ? 8 : 4
  const scale = active ? 1.15 : 1
  const pill = active ? "bg-primary text-primary-foreground" : "bg-background/90 text-foreground"
  const glow = active
    ? `<div style="position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:${CAR_WIDTH}px;height:6px;background:radial-gradient(ellipse, rgba(255,215,0,0.6) 0%, transparent 70%);border-radius:50%;animation:splash-car-pulse 1.5s ease-in-out infinite"></div><style>@keyframes splash-car-pulse { 0%, 100% { opacity: 0.6; transform: translateX(-50%) scale(1); } 50% { opacity: 1; transform: translateX(-50%) scale(1.2); } }</style>`
    : ""
  const html = `<div class="car-3d-container" style="position:relative;width:${CAR_WIDTH}px;height:${CAR_HEIGHT + 20}px;transform:scale(${scale});transition:transform 0.2s ease"><div class="${pill} rounded-xl shadow-xl px-2.5 py-1 text-xs font-bold whitespace-nowrap" style="position:absolute;bottom:${CAR_HEIGHT + 14}px;left:50%;transform:translateX(-50%)">${label}</div><div style="position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:${CAR_WIDTH * 0.8}px;height:${shadow * 2}px;background:radial-gradient(ellipse, rgba(0,0,0,0.4) 0%, transparent 70%);border-radius:50%;filter:blur(2px)"></div><div style="position:absolute;bottom:${10 + lift}px;left:0;width:${CAR_WIDTH}px;height:${CAR_HEIGHT}px"><img src="${image}" alt="" style="width:100%;height:100%;object-fit:contain;filter:drop-shadow(2px 4px 3px rgba(0,0,0,0.3))"/></div>${glow}</div>`
  return L.divIcon({ html, className: "car-3d-icon", iconSize: [CAR_WIDTH, CAR_HEIGHT + 20], iconAnchor: [CAR_WIDTH / 2 - nudge[0], CAR_HEIGHT + 10 - nudge[1]] })
}

type Metres = [number, number]

interface RoadSquare {
  key: string
  stop: number
}

interface Road {
  metres: Metres[]
  lengths: number[]
  total: number
  squares: RoadSquare[]
}

interface SquareRun {
  key: string
  from: number
  to: number
}

function toMetres(point: LatLng): Metres {
  const [easting, northing] = proj4("EPSG:4326", BNG, [point[1], point[0]])
  return [easting!, northing!]
}

function toLatLng(point: Metres): LatLng {
  const [lng, lat] = proj4(BNG, "EPSG:4326", point)
  return [lat!, lng!]
}

function squareKey(point: Metres): string {
  return `${Math.floor(point[0] / 1000) * 1000}-${Math.floor(point[1] / 1000) * 1000}`
}

function squareCorners(key: string): LatLng[] {
  const [e, n] = key.split("-").map(Number) as [number, number]
  return [toLatLng([e, n]), toLatLng([e + 1000, n]), toLatLng([e + 1000, n + 1000]), toLatLng([e, n + 1000])]
}

function metresAlong(metres: Metres[], lengths: number[], distance: number): Metres {
  let remaining = Math.max(0, distance)
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!
    if (remaining <= length) {
      const start = metres[index]!
      const end = metres[index + 1]!
      const t = length === 0 ? 0 : remaining / length
      return [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]
    }
    remaining -= length
  }
  return metres[metres.length - 1]!
}

function pointOnRoad(road: Road, distance: number): LatLng {
  return toLatLng(metresAlong(road.metres, road.lengths, Math.min(distance, road.total)))
}

function roadBetween(road: Road, from: number, to: number): LatLng[] {
  const points: LatLng[] = [pointOnRoad(road, from)]
  let travelled = 0
  road.lengths.forEach((length, index) => {
    travelled += length
    if (travelled > from && travelled < to) points.push(toLatLng(road.metres[index + 1]!))
  })
  points.push(pointOnRoad(road, to))
  return points
}

function buildRoad(route: LatLng[]): Road {
  const metres = route.map(toMetres)
  const lengths = metres.slice(1).map((point, index) => Math.hypot(point[0] - metres[index]![0], point[1] - metres[index]![1]))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  const runs: SquareRun[] = []
  for (let distance = 0; distance <= total; distance += 20) {
    const key = squareKey(metresAlong(metres, lengths, distance))
    const last = runs[runs.length - 1]
    if (last && last.key === key) {
      last.to = distance
    } else {
      runs.push({ key, from: distance, to: distance })
    }
  }
  const squares = runs
    .filter((run) => run.to - run.from >= 150)
    .reduce<SquareRun[]>((merged, run) => {
      const last = merged[merged.length - 1]
      if (last && last.key === run.key) {
        last.to = run.to
        return merged
      }
      return [...merged, { ...run }]
    }, [])
    .map((run) => ({ key: run.key, stop: (run.from + run.to) / 2 }))
  return { metres, lengths, total, squares }
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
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
    const container = containerRef.current
    if (!container) return

    const road = buildRoad(ROUTE)
    const map = L.map(container, {
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      touchZoom: false,
      zoomSnap: 0.25,
    })

    const wide = container.clientWidth >= 768
    map.fitBounds(L.latLngBounds(ROUTE), {
      paddingTopLeft: [wide ? Math.min(container.clientWidth * 0.45, 560) : 24, 120],
      paddingBottomRight: [wide ? 48 : 24, 80],
      maxZoom: 14,
    })

    L.tileLayer(`https://api.os.uk/maps/raster/v1/zxy/Outdoor_3857/{z}/{x}/{y}.png?key=${apiKey}`, {
      maxZoom: 20,
      keepBuffer: 4,
    }).addTo(map)

    POIS.forEach((poi) => {
      L.marker(poi.position, { icon: poiIcon(poi.svg, poi.colour, poi.tokens), interactive: false }).addTo(map)
    })

    const highlight = L.layerGroup().addTo(map)
    const lastSquare = road.squares.length - 1
    const squareAt = (index: number) => road.squares[Math.min(index, lastSquare)]!
    const positions = CARS.map((car) => car.startSquare)
    const markers = CARS.map((car) =>
      L.marker(pointOnRoad(road, squareAt(car.startSquare).stop), {
        icon: carIcon(car.name, car.image, false, car.nudge),
        interactive: false,
        zIndexOffset: 1000,
      }).addTo(map),
    )

    let turn = 0
    let rollIndex = 0
    let frame = 0
    let timer = 0

    const showMove = (from: number, to: number) => {
      highlight.clearLayers()
      for (let index = from + 1; index <= to; index++) {
        const endpoint = index === to
        const colour = endpoint ? colours.exactEndpoint : colours.osMapsPurple
        L.polygon(squareCorners(squareAt(index).key), {
          color: colour,
          weight: endpoint ? 3 : 2,
          fillColor: colour,
          fillOpacity: endpoint ? 0.5 : 0.3,
          interactive: false,
        }).addTo(highlight)
      }
      L.polyline(roadBetween(road, squareAt(from).stop, squareAt(to).stop), {
        color: colours.osMapsPurple,
        weight: 6,
        opacity: 0.8,
        lineCap: "round",
        lineJoin: "round",
        interactive: false,
      }).addTo(highlight)
    }

    const resetRace = () => {
      highlight.clearLayers()
      CARS.forEach((car, index) => {
        positions[index] = car.startSquare
        markers[index]!.setLatLng(pointOnRoad(road, squareAt(car.startSquare).stop))
      })
      turn = 0
      timer = window.setTimeout(takeTurn, 1200)
    }

    const takeTurn = () => {
      if (positions.every((position) => position >= lastSquare)) {
        timer = window.setTimeout(resetRace, 1500)
        return
      }
      while (positions[turn % CARS.length]! >= lastSquare) turn++
      const carIndex = turn % CARS.length
      const car = CARS[carIndex]!
      const marker = markers[carIndex]!
      const [first, second] = ROLLS[rollIndex % ROLLS.length]!
      rollIndex++
      const from = positions[carIndex]!
      const to = Math.min(from + first + second, lastSquare)
      marker.setIcon(carIcon(`${car.name} rolling...`, car.image, true, car.nudge))
      marker.setZIndexOffset(2000)

      timer = window.setTimeout(() => {
        marker.setIcon(carIcon(`${car.name} rolled ${first} + ${second}`, car.image, true, car.nudge))
        showMove(from, to)
        const startDistance = squareAt(from).stop
        const endDistance = squareAt(to).stop
        const duration = Math.max(1, to - from) * 650

        timer = window.setTimeout(() => {
          const started = performance.now()
          const step = (now: number) => {
            const t = Math.min(1, (now - started) / duration)
            marker.setLatLng(pointOnRoad(road, startDistance + (endDistance - startDistance) * easeInOut(t)))
            if (t < 1) {
              frame = window.requestAnimationFrame(step)
              return
            }
            positions[carIndex] = to
            timer = window.setTimeout(() => {
              highlight.clearLayers()
              marker.setIcon(carIcon(car.name, car.image, false, car.nudge))
              marker.setZIndexOffset(1000)
              turn++
              timer = window.setTimeout(takeTurn, 500)
            }, 900)
          }
          frame = window.requestAnimationFrame(step)
        }, 700)
      }, 900)
    }

    if (animate) {
      timer = window.setTimeout(takeTurn, 1500)
    }

    return () => {
      window.clearTimeout(timer)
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
