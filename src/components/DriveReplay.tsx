"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import { RoundedBox } from "@react-three/drei"
import * as THREE from "three"
import L from "leaflet"
import { Pause, Play, RotateCcw, Loader2 } from "lucide-react"
import { type Drive } from "@/lib/race"
import { driveCoordinates } from "@/lib/road-data"
import { colours, outdoorTiles, pluraliseWithCount } from "@/lib/utils"
import { carColorForStyle } from "@/stores/car-store"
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
  const path = points.map(p => new THREE.Vector3(p.x - left * 256, 0, p.y - top * 256))
  const curve = new THREE.CatmullRomCurve3(path)
  curve.arcLengthDivisions = Math.max(400, path.length * 4)
  return { width, height, left, top, zoom, curve, path }
}

type Course = ReturnType<typeof course>

async function loadBoard(track: Course, key: string) {
  const { width, height, left, top, zoom, path } = track
  const canvas = document.createElement("canvas")
  canvas.width = width * 256
  canvas.height = height * 256
  const ctx = canvas.getContext("2d")!
  await Promise.all(Array.from({ length: width * height }, async (_, i) => {
    const image = new Image()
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
  ctx.strokeStyle = "white"
  ctx.lineWidth = 12
  ctx.stroke()
  ctx.strokeStyle = colours.osOrange
  ctx.lineWidth = 8
  ctx.stroke()
  ctx.strokeStyle = "white"
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 6])
  ctx.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

type Point = [number, number, number]

function Part({ size, pos, color, radius = 0.04 }: { size: Point; pos: Point; color: string; radius?: number }) {
  return <RoundedBox args={size} position={pos} radius={radius} smoothness={3} castShadow>
    <meshStandardMaterial color={color} roughness={0.26} metalness={0.16} />
  </RoundedBox>
}

function Miniature({ color, spin }: { color: string; spin: number }) {
  const white = "#fffcf8"
  const glass = "#142338"
  return (
    <group scale={32}>
      <Part size={[0.98, 0.32, 1.76]} pos={[0, 0.32, 0]} radius={0.12} color={color} />
      <Part size={[0.86, 0.45, 1.15]} pos={[0, 0.55, -0.17]} radius={0.17} color={glass} />
      <Part size={[0.80, 0.085, 0.98]} pos={[0, 0.76, -0.18]} color={white} />
      <Part size={[0.52, 0.18, 0.07]} pos={[0, 0.31, 0.87]} color="#1f2230" />
      <Part size={[0.27, 0.088, 0.03]} pos={[0, 0.32, -0.884]} color="#ffbe0a" />
      {[-1, 1].map(side => (
        <group key={side}>
          <Part size={[0.065, 0.29, 0.075]} pos={[side * 0.383, 0.57, -0.68]} color={color} />
          <Part size={[0.035, 0.028, 0.12]} pos={[side * 0.48, 0.39, -0.065]} color="#e0e3e9" />
          <Part size={[0.05, 0.023, 1.39]} pos={[side * 0.443, 0.46, 0]} color={white} />
          <Part size={[0.105, 0.012, 0.39]} pos={[side * 0.14, 0.48, 0.57]} color={white} />
          <Part size={[0.045, 0.31, 0.06]} pos={[side * 0.42, 0.57, -0.21]} color={color} />
          <Part size={[0.15, 0.1, 0.09]} pos={[side * 0.48, 0.56, 0.26]} color={white} />
          <Part size={[0.94, 0.07, 0.11]} pos={[0, 0.19, side * 0.845]} color="#bac3ca" />
          <Part size={[0.15, 0.16, 0.08]} pos={[side * 0.33, 0.34, -0.86]} color="#940017" />
          <mesh position={[side * 0.337, 0.366, 0.852]}>
            <sphereGeometry args={[0.083, 16, 12]} />
            <meshStandardMaterial color="white" emissive="#ffe99e" emissiveIntensity={0.65} />
          </mesh>
          {[-0.54, 0.54].map(z => (
            <group key={z} position={[side * 0.44, 0.19, z]} rotation={[spin, 0, Math.PI / 2]}>
              <mesh castShadow><cylinderGeometry args={[0.19, 0.19, 0.165, 24]} /><meshStandardMaterial color="#171922" /></mesh>
              <mesh><cylinderGeometry args={[0.12, 0.12, 0.18, 16]} /><meshStandardMaterial color="#bcc7d5" /></mesh>
              <Part size={[0.034, 0.186, 0.217]} pos={[0, 0, 0]} color="#414254" />
              <mesh><cylinderGeometry args={[0.058, 0.058, 0.19, 12]} /><meshStandardMaterial color="#24304a" /></mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}

function RaceScene({ track, texture, color, progress }: { track: Course; texture: THREE.Texture; color: string; progress: number }) {
  const car = useRef<THREE.Group>(null)
  const posts = useGameStore(s => s.selectedPois)
  const target = useMemo(() => {
    const center = new THREE.Object3D()
    center.position.set(track.width * 128, 0, track.height * 128)
    return center
  }, [track])
  const { curve, width, height } = track
  useFrame(({ camera, size }) => {
    if (!car.current) return
    const position = curve.getPointAt(progress)
    const offset = Math.min(0.12, 12 / curve.getLength())
    const heading = curve.getPointAt(Math.min(1, progress + offset)).sub(curve.getPointAt(Math.max(0, progress - offset)))
    car.current.position.copy(position)
    car.current.rotation.y = Math.atan2(heading.x, heading.z)
    const angle = 0.48 + progress * 0.46
    const scale = Math.max(1, 0.84 * size.height / size.width)
    camera.position.set(Math.sin(angle) * 210, 152, Math.cos(angle) * 210).multiplyScalar(scale).add(position)
    camera.lookAt(position.x, 6, position.z)
  })
  return (
    <>
      <color attach="background" args={["#353598"]} />
      <primitive object={target} />
      <hemisphereLight intensity={1.8} color="white" groundColor="#9197c2" />
      <directionalLight castShadow position={[width * 128 - 300, 800, height * 128 + 280]} target={target}
        intensity={2.1} shadow-mapSize={[2048, 2048]} shadow-camera-left={-800} shadow-camera-right={800}
        shadow-camera-top={800} shadow-camera-bottom={-800} shadow-camera-far={1800} shadow-bias={-0.00012} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[width * 128, 0, height * 128]}>
        <planeGeometry args={[width * 256, height * 256]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[width * 128, 0.06, height * 128]} receiveShadow>
        <planeGeometry args={[width * 256, height * 256]} />
        <shadowMaterial opacity={0.29} />
      </mesh>
      {[0, 1].map(n => (
        <group key={n} position={curve.getPointAt(n)}>
          <mesh position={[0, 1, 0]} castShadow>
            <cylinderGeometry args={[19, 21, 2, 48]} />
            <meshStandardMaterial color={n ? colours.osMapsPink : colours.osMapsPurple} />
          </mesh>
          <Part size={[1.8, 46, 1.8]} pos={[-20, 23, 0]} color="white" />
          <Part size={[25, 15, 2.2]} pos={[-32, 38, 0]} color={n ? colours.osMapsPink : colours.osMapsPurple} />
          {n === 1 && Array.from({ length: 15 }, (_, i) => (
            <Part key={i} size={[5, 5, 2.4]} pos={[-42 + i % 5 * 5, 33 + 5 * Math.floor(i / 5), 0]} color={i % 2 ? "#161f38" : "#ffffff"} />
          ))}
        </group>
      ))}
      {posts?.map(post => {
        const point = L.CRS.EPSG3857.latLngToPoint(L.latLng(post.lat, post.lng), track.zoom)
        const x = point.x - track.left * 256
        const z = point.y - track.top * 256
        if (x < 20 || z < 20 || x > width * 256 - 20 || z > height * 256 - 20) return null
        const color = POI_COLOURS[post.category as PoiCategory]
        const near = track.path.find(p => Math.hypot(x - p.x, z - p.z) < 40)
        return <group key={post.category} position={[near ? near.x + (x < near.x ? -40 : 40) : x, 0, z]}>
          {[0, 1, 2].map(i => <group key={i} position={[i, 4 + 7 * i, 0]}>
            <mesh castShadow><cylinderGeometry args={[16, 16, 7, 36]} /><meshStandardMaterial color={color} /></mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 3.4, 0]}>
              <torusGeometry args={[13, 0.65, 8, 40]} /><meshStandardMaterial color="white" />
            </mesh>
          </group>)}
        </group>
      })}
      <group ref={car}><Miniature color={color} spin={progress * curve.getLength() / 6.08} /></group>
    </>
  )
}

export default function DriveReplay({ drive, onClose }: { drive: Drive; onClose: () => void }) {
  const token = useMapStore(s => s.accessToken?.access_token)
  const track = useMemo(() => course(drive), [drive])
  const [texture, setTexture] = useState<THREE.Texture | null>(null)
  const [error, setError] = useState(false)
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches)
  const [progress, setProgress] = useState(0)
  const ended = progress >= 1
  useEffect(() => {
    if (!token) return
    let active = true
    let loaded: THREE.Texture | null = null
    loadBoard(track, token).then(map => {
      if (active) {
        loaded = map
        setTexture(map)
      } else map.dispose()
    }).catch(() => { if (active) setError(true) })
    return () => { active = false; loaded?.dispose() }
  }, [track, token])
  useEffect(() => {
    if (!playing || !texture || ended) return
    const duration = Math.max(5000, Math.min(16000, track.curve.getLength() * 17))
    let previous = performance.now()
    let frame = requestAnimationFrame(advance)
    function advance(now: number) {
      const dt = Math.min(100, now - previous)
      previous = now
      setProgress(value => Math.min(1, value + dt / duration))
      frame = requestAnimationFrame(advance)
    }
    return () => cancelAnimationFrame(frame)
  }, [playing, texture, track, ended])
  const toggle = () => {
    if (ended) setProgress(0)
    setPlaying(ended || !playing)
  }
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="w-[96vw] max-w-5xl gap-0 overflow-hidden rounded-2xl border-0 bg-os-blue p-0 text-white sm:rounded-2xl">
        <div className="flex items-baseline gap-3 bg-os-purple px-4 py-4 pr-10">
          <DialogTitle className="shrink-0">3D replay</DialogTitle>
          <DialogDescription className="truncate text-white">{drive.player} · {pluraliseWithCount(drive.path.length, "square")}</DialogDescription>
        </div>
        <div className="relative grid h-[min(62dvh,640px)] place-items-center">
          {error || !token ? <p className="p-6 text-center">The OS tiles couldn’t load. Close and try again.</p> : texture ? (
            <Canvas shadows="basic" flat dpr={[1, 1.6]} frameloop="demand" camera={{ fov: 44, near: 1, far: 3000 }} fallback={<p>3D replay needs WebGL.</p>}>
              <RaceScene track={track} texture={texture} color={carColorForStyle(drive.car)} progress={progress} />
            </Canvas>
          ) : <Loader2 className="animate-spin" />}
          <span className="absolute right-0 bottom-0 bg-white/90 px-1.5 text-[9px] text-black sm:text-[10px]">© Ordnance Survey Crown copyright and database rights 2024 OS 100018976</span>
        </div>
        <div className="flex items-center gap-4 px-5 py-2">
          <Button size="icon" variant="ghost" aria-label={ended ? "Restart" : playing ? "Pause" : "Play"} onClick={toggle} disabled={!texture}>
            {ended ? <RotateCcw /> : playing ? <Pause /> : <Play />}
          </Button>
          <input className="h-10 min-w-0 flex-1 accent-os-orange" type="range" aria-label="Replay position" value={progress} min={0} max={1} step={0.001}
            onChange={e => { setPlaying(false); setProgress(e.currentTarget.valueAsNumber) }} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
