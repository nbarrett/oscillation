"use client"

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import Image from "next/image"
import ReplayCar, { Part } from "./ReplayCar"
import { ReplayLandscape, StudioReflections } from "./ReplayLandscape"
import * as THREE from "three"
import L from "leaflet"
import { Pause, Play, RotateCcw, Loader2 } from "lucide-react"
import { type Drive } from "@/lib/race"
import { driveCoordinates } from "@/lib/road-data"
import { colours, log, outdoorTiles, pluraliseWithCount } from "@/lib/utils"
import { carImageForStyle, carLabelForStyle } from "@/stores/car-store"
import { useGameStore } from "@/stores/game-store"
import { POI_COLOURS } from "@/stores/poi-icons"
import { type PoiCategory } from "@/lib/poi-categories"
import { useMapStore } from "@/stores/map-store"
import { Button } from "./ui/button"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog"

function course(drive: Drive) {
  const route = driveCoordinates(drive.start, drive.path)
  const project = (zoom: number) => route.map(point => L.CRS.EPSG3857.latLngToPoint(L.latLng(point), zoom))
  let zoom = 14
  let points = project(zoom)
  while (zoom > 9 && Math.max(...Object.values(L.bounds(points).getSize())) > 660) points = project(--zoom)
  const { min, max } = L.bounds(points)
  const left = Math.floor((min!.x - 340) / 256)
  const top = Math.floor((min!.y - 340) / 256)
  const width = Math.ceil((max!.x + 340) / 256) - left
  const height = Math.ceil((max!.y + 340) / 256) - top
  const raw = points.map(p => new THREE.Vector3(p.x - left * 256, 0, p.y - top * 256))
  const line = new THREE.CatmullRomCurve3(raw)
  line.arcLengthDivisions = Math.max(500, raw.length * 5)
  const spaced = line.getSpacedPoints(Math.max(2, Math.ceil(line.getLength() / 8)))
  const smooth = spaced.map((p, i) => i === 0 || i === spaced.length - 1 ? p : p.clone().multiplyScalar(2).add(spaced[i - 1]).add(spaced[i + 1]).multiplyScalar(0.25))
  const curve = new THREE.CatmullRomCurve3(smooth)
  curve.arcLengthDivisions = Math.max(500, smooth.length * 5)
  const path = curve.getSpacedPoints(Math.max(2, Math.ceil(curve.getLength() / 2)))
  return { width, height, left, top, zoom, curve, path }
}

type Course = ReturnType<typeof course>

async function loadBoard(track: Course, key: string) {
  const { width, height, left, top, zoom, path } = track
  const canvas = document.createElement("canvas")
  canvas.width = width * 512
  canvas.height = height * 512
  const ctx = canvas.getContext("2d")!
  ctx.scale(2, 2)
  await Promise.all(Array.from({ length: width * height }, async (_, i) => {
    const image = new window.Image()
    const x = i % width
    const y = Math.floor(i / width)
    image.crossOrigin = "anonymous"
    image.src = L.Util.template(outdoorTiles(key), { z: zoom, x: x + left, y: y + top })
    await image.decode()
    ctx.drawImage(image, x * 256, y * 256, 256, 256)
  }))
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.beginPath()
  for (const p of path) ctx.lineTo(p.x, p.z)
  for (const [color, width] of [["#ac755c", 37], ["#fff3cb", 35], ["#b73532", 30], ["#db4941", 28]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  ctx.strokeStyle = "#fff5d8"
  ctx.lineWidth = 1.25
  ctx.setLineDash([6, 7])
  ctx.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

type View = "Cinematic" | "Chase" | "Aerial"

function RaceScene({ track, texture, style, progress, view }: { track: Course; texture: THREE.Texture; style: string; progress: number; view: View }) {
  const car = useRef<THREE.Group>(null)
  const light = useRef<THREE.DirectionalLight>(null)
  const motion = useRef({ steering: 0, spin: 0 })
  const invalidate = useThree(s => s.invalidate)
  useLayoutEffect(() => { invalidate() }, [invalidate, progress, view])
  const target = useMemo(() => new THREE.Object3D(), [])
  const { curve } = track
  const length = curve.getLength()
  const distance = Math.max(1, length)
  const sample = (offset: number) => curve.getPointAt(THREE.MathUtils.clamp(progress + offset / distance, 0, 1))
  const position = sample(0)
  const direction = sample(13).sub(sample(-13)).normalize()
  const ahead = sample(22).sub(position).normalize()
  const yaw = Math.atan2(direction.x, direction.z)
  const steering = THREE.MathUtils.clamp(direction.z * ahead.x - direction.x * ahead.z, -0.42, 0.42)
  const compass = sample(48).sub(sample(-48))
  const bearing = Math.atan2(compass.x, compass.z)
  const heading = useRef(bearing)
  const previous = useRef(progress)
  useFrame(({ camera, size }, delta) => {
    if (!car.current || !light.current) return
    motion.current.steering = steering
    motion.current.spin = progress * distance / 3.91
    const angle = bearing - heading.current
    if (Math.abs(progress - previous.current) > 0.04) heading.current = bearing
    else heading.current += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, delta * 3.8)
    previous.current = progress
    car.current.position.copy(position)
    car.current.rotation.set(0, yaw, -steering * 0.07, "YXZ")
    target.position.copy(position)
    light.current.position.set(-120, 214, 107).add(position)
    const aspect = size.width / size.height
    const scale = Math.max(1, Math.min(1.8, 0.99 / aspect))
    const orbit = view === "Chase" ? Math.PI + 0.25 : 0.86 + progress * 0.93
    const azimuth = view === "Aerial" ? 0.07 : heading.current + orbit
    const radius = view === "Aerial" ? 90 : view === "Chase" ? 89 : 97 + 12 * Math.sin(Math.PI * progress)
    const altitude = view === "Aerial" ? 205 : view === "Chase" ? 49 : 48 + 20 * Math.sin(Math.PI * progress)
    camera.position.set(Math.sin(azimuth) * radius, altitude, Math.cos(azimuth) * radius).multiplyScalar(scale).add(position)
    const focus = view === "Chase" ? sample(18) : position
    camera.lookAt(focus.x, view === "Aerial" ? 0 : 6, focus.z)
  }, -1)
  return (
    <>
      <color attach="background" args={["#f0e6cb"]} />
      <fog attach="fog" args={["#f0e6cb", 175, 395]} />
      <StudioReflections />
      <primitive object={target} />
      <hemisphereLight intensity={1.32} color="#ecf5ff" groundColor="#e8b87b" />
      <directionalLight ref={light} castShadow color="#fff1d5" target={target}
        intensity={2.45} shadow-mapSize={[2048, 2048]} shadow-camera-left={-138} shadow-camera-right={138}
        shadow-camera-top={138} shadow-camera-bottom={-138} shadow-camera-far={560} shadow-normalBias={0.075} shadow-bias={-0.00018} />
      <ReplayBoard track={track} texture={texture} />
      <group ref={car}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.14, 0]} scale={[10, 20, 1]}>
          <circleGeometry args={[1, 40]} /><meshBasicMaterial color="#1a0c15" transparent opacity={0.34} />
        </mesh>
        <ReplayCar style={style} motion={motion} />
      </group>
    </>
  )
}

const ReplayBoard = memo(function ReplayBoard({ track, texture }: { track: Course; texture: THREE.Texture }) {
  const posts = useGameStore(s => s.selectedPois)
  const { curve, width, height } = track
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[width * 128, 0, height * 128]}>
        <planeGeometry args={[width * 256, height * 256]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[width * 128, 0.06, height * 128]} receiveShadow>
        <planeGeometry args={[width * 256, height * 256]} />
        <shadowMaterial color="#221829" opacity={0.34} />
      </mesh>
      <ReplayLandscape curve={curve} />
      {[0, 1].map(n => {
        const tangent = curve.getTangentAt(n)
        return (
          <group key={n} position={curve.getPointAt(n)} rotation={[0, Math.atan2(tangent.x, tangent.z), 0]}>
            <Part size={[0.8, 25, 0.8]} pos={[-20, 12.5, 0]} color="white" />
            <Part size={[15, 9, 0.6]} pos={[-27.5, 20, 0]} color={n ? colours.osMapsPink : colours.osMapsPurple} />
            {n === 1 && Array.from({ length: 15 }, (_, i) => (
              <Part key={i} size={[3, 3, 0.8]} pos={[-33.5 + i % 5 * 3, 17 + 3 * Math.floor(i / 5), 0]} color={i % 2 ? "#161f38" : "#ffffff"} />
            ))}
          </group>
        )
      })}
      {posts?.map(post => {
        const point = L.CRS.EPSG3857.latLngToPoint(L.latLng(post.lat, post.lng), track.zoom)
        const x = point.x - track.left * 256
        const z = point.y - track.top * 256
        if (x < 20 || z < 20 || x > width * 256 - 20 || z > height * 256 - 20) return null
        const color = POI_COLOURS[post.category as PoiCategory]
        const near = track.path.find(p => Math.hypot(x - p.x, z - p.z) < 38)
        return <group key={post.category} position={[near ? near.x + (x < near.x ? -44 : 44) : x, 0, z]} scale={0.64}>
          {[0, 1, 2].map(i => <group key={i} position={[i, 4 + 7 * i, 0]}>
            <mesh castShadow><cylinderGeometry args={[16, 16, 7, 36]} /><meshStandardMaterial color={color} /></mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 3.4, 0]}>
              <torusGeometry args={[13, 0.65, 8, 40]} /><meshStandardMaterial color="white" />
            </mesh>
          </group>)}
        </group>
      })}
    </>
  )
})

export default function DriveReplay({ drive, onClose }: { drive: Drive; onClose: () => void }) {
  const me = useGameStore(s => s.localPlayerName)
  const [drivers] = useState(() => {
    const recent = useGameStore.getState().race?.recentDrives ?? []
    return [drive, ...recent.filter(d => d.player !== drive.player)]
  })
  const [selected, setSelected] = useState(() => {
    const { phase, winnerName } = useGameStore.getState()
    const preferred = phase === "ended" ? winnerName : me
    return Math.max(0, drivers.findIndex(d => d.player === preferred))
  })
  const [view, setView] = useState<View>("Cinematic")
  const active = drivers[selected]
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="w-[96vw] max-w-6xl gap-0 overflow-hidden rounded-2xl border-0 bg-[#171637] p-0 text-white sm:rounded-3xl [&>button]:rounded-full [&>button]:bg-white/10 [&>button]:p-2">
        <div className="flex items-center gap-3 bg-os-purple px-4 py-3 pr-16 sm:px-6 sm:pr-20">
          <div className="hidden h-11 w-20 shrink-0 place-items-center rounded-xl bg-white sm:grid">
            <Image width={76} height={40} src={carImageForStyle(active.car)} alt={carLabelForStyle(active.car)} className="h-10 w-[76px] object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base font-extrabold">{active.player} · {carLabelForStyle(active.car)}</DialogTitle>
            <DialogDescription className="text-xs text-white/85"><span className="hidden sm:inline">3D replay · </span>{pluraliseWithCount(active.path.length, "square")}{active.previousSquares ? " inland" : ""}{active.roll && " · Rolled " + active.roll.join(" + ")}</DialogDescription>
          </div>
          {drivers.length > 1 && (
            <select aria-label="Replay driver" className="max-w-[36%] rounded-xl border border-white/30 bg-os-purple p-2 text-sm font-bold" value={selected} onChange={e => setSelected(Number(e.target.value))}>
              {drivers.map((d, i) => <option key={d.player} value={i}>{d.player === me ? "My drive" : d.player}</option>)}
            </select>
          )}
        </div>
        <ReplayPlayer key={selected} drive={active} view={view} onView={setView} />
      </DialogContent>
    </Dialog>
  )
}

function ReplayPlayer({ drive, view, onView }: { drive: Drive; view: View; onView: (view: View) => void }) {
  const token = useMapStore(s => s.accessToken?.access_token)
  const track = useMemo(() => course(drive), [drive])
  const [texture, setTexture] = useState<THREE.Texture | null>(null)
  const [error, setError] = useState(false)
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches)
  const [progress, setProgress] = useState(0)
  const ended = progress >= 1
  const duration = Math.max(7, Math.min(22, track.curve.getLength() / 46))
  useEffect(() => {
    if (!token) return
    let active = true
    let loaded: THREE.Texture | null = null
    loadBoard(track, token).then(map => {
      if (active) {
        loaded = map
        setTexture(map)
      } else map.dispose()
    }).catch(error => {
      if (active) {
        log.warn("Unable to prepare the replay map", error)
        setError(true)
      }
    })
    return () => { active = false; loaded?.dispose() }
  }, [track, token])
  useEffect(() => {
    if (!playing || !texture || ended) return
    let previous = performance.now()
    let frame = requestAnimationFrame(advance)
    function advance(now: number) {
      const dt = Math.min(100, now - previous)
      previous = now
      setProgress(value => Math.min(1, value + dt / (1000 * duration)))
      frame = requestAnimationFrame(advance)
    }
    return () => cancelAnimationFrame(frame)
  }, [playing, texture, duration, ended])
  const toggle = () => {
    if (ended) setProgress(0)
    setPlaying(ended || !playing)
  }
  return (
    <>
      <div className="relative grid h-[min(72dvh,calc(94dvh-142px),720px)] min-w-0 place-items-center overflow-hidden">
        {error || !token ? <p className="p-6 text-center">The OS tiles couldn’t load. Close and try again.</p> : texture ? (
          <Canvas shadows flat gl={{ antialias: true }} dpr={[1, 1.65]} frameloop="demand" camera={{ fov: 38, near: 0.6, far: 2200 }} fallback={<p>3D replay needs WebGL.</p>}>
            <RaceScene track={track} texture={texture} style={drive.car} progress={progress} view={view} />
          </Canvas>
        ) : <Loader2 className="animate-spin" aria-label="Loading the drive" />}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_48%,#241b4526)]" />
        <div className="absolute top-3 left-1/2 flex -translate-x-1/2 rounded-2xl bg-[#15132b]/80 p-1 text-white shadow-lg backdrop-blur-md sm:top-5">
          {(["Cinematic", "Chase", "Aerial"] as const).map(mode => (
            <button key={mode} aria-pressed={view === mode} className="rounded-xl px-3 py-2 text-xs font-bold transition-colors hover:bg-white/10 aria-pressed:bg-white aria-pressed:text-os-purple sm:px-4 sm:text-sm"
              onClick={() => onView(mode)}>{mode}</button>
          ))}
        </div>
        <span className="absolute right-0 bottom-0 bg-white/90 px-1.5 text-[9px] text-black sm:text-[10px]">© Ordnance Survey Crown copyright and database rights 2024 OS 100018976</span>
      </div>
      <div className="flex items-center gap-4 px-5 py-3">
        <Button size="icon" variant="ghost" className="shrink-0 rounded-full bg-white text-os-purple" aria-label={ended ? "Restart" : playing ? "Pause" : "Play"} onClick={toggle} disabled={!texture}>
          {ended ? <RotateCcw size={19} /> : playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
        </Button>
        <input className="h-10 min-w-0 flex-1 cursor-pointer accent-os-orange" type="range" aria-label="Replay position" value={progress} min={0} max={1} step={0.001}
          onChange={e => { setPlaying(false); setProgress(e.currentTarget.valueAsNumber) }} />
        <span className="text-xs font-semibold tabular-nums">{Math.round(progress * duration)} / {Math.round(duration)}s</span>
      </div>
    </>
  )
}
