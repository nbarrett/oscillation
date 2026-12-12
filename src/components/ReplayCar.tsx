"use client"

import { memo, useEffect, useMemo, useRef, type RefObject } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { RoundedBox } from "@react-three/drei"
import { CarStyle, carColorForStyle } from "@/stores/car-store"

type Family = "super" | "sport" | "saloon" | "classic" | "hatch" | "beetle" | "utility" | "roadster"
type Dimensions = [Family, number, number, number, number]
const models: Record<CarStyle, Dimensions> = {
  FERRARI_RED: ["super", 4.56, 1.25, -0.43, 0.83],
  LAMBORGHINI_BLACK: ["super", 4.7, 1.14, -0.24, 0.7],
  PORSCHE_YELLOW: ["utility", 4.84, 1.72, -0.45, 1.66],
  ASTON_MARTIN_GREEN: ["sport", 4.74, 1.31, -0.62, 0.91],
  MCLAREN_ORANGE: ["super", 4.53, 1.23, -0.18, 0.78],
  BUGATTI_BLUE: ["super", 4.5, 1.2, -0.27, 0.65],
  MERCEDES_SILVER: ["saloon", 4.95, 1.5, -0.33, 1.23],
  BMW_WHITE: ["saloon", 4.71, 1.42, -0.38, 1.12],
  AUDI_GREY: ["super", 4.43, 1.27, -0.22, 0.84],
  JAGUAR_PURPLE: ["sport", 4.55, 1.27, -0.53, 0.94],
  LOTUS_GREEN: ["super", 4.04, 1.18, -0.36, 0.73],
  CORVETTE_RED: ["super", 4.68, 1.24, -0.27, 0.77],
  MUSTANG_BLUE: ["classic", 4.8, 1.38, -0.48, 1.03],
  ROLLS_ROYCE_BLACK: ["classic", 5.54, 1.65, -0.5, 1.45],
  BENTLEY_CREAM: ["classic", 4.92, 1.51, -0.45, 1.25],
  TESLA_WHITE: ["saloon", 4.85, 1.45, -0.24, 1.17],
  MINI_RED: ["hatch", 3.77, 1.56, -0.42, 1.26],
  VW_BEETLE_YELLOW: ["beetle", 4.15, 1.57, -0.29, 1.06],
  LAND_ROVER_GREEN: ["utility", 4.53, 1.97, -0.42, 1.53],
  ALFA_ROMEO_RED: ["sport", 4.21, 1.24, -0.31, 0.86],
  BUMBLY: ["roadster", 3.98, 1.22, -0.42, 0.86],
}

export type Vector = [number, number, number]
const glass = "#112139"
const rubber = "#14151c"
const bright = "#dce4ef"
const ivory = "#fffaf3"
const gold = "#b8963e"

export function Part({ size, pos, color, radius = 0.04, tilt = 0 }: { size: Vector; pos: Vector; color: string; radius?: number; tilt?: number }) {
  return <RoundedBox args={size} position={pos} rotation={[tilt, 0, 0]} radius={radius} smoothness={2} castShadow>
    <meshStandardMaterial color={color} roughness={0.28} metalness={color === bright ? 0.78 : 0.14} />
  </RoundedBox>
}

function shell(rows: [number, number, number, number][], exponent: number) {
  const segments = 40
  const vertices: number[] = []
  const indices: number[] = []
  const rounded = (value: number) => Math.sign(value) * Math.pow(Math.abs(value), exponent)
  rows.forEach(([z, width, floor, roof], row) => {
    for (let i = 0; i < segments; i++) {
      const angle = i * Math.PI * 2 / segments
      const y = rounded(Math.sin(angle))
      vertices.push(width * rounded(Math.cos(angle)) * (1 - 0.045 * y), floor + (roof - floor) * (1 + y) / 2, z)
      if (!row) continue
      const a = (row - 1) * segments + i
      const b = (row - 1) * segments + (i + 1) % segments
      indices.push(a, b, a + segments, b, b + segments, a + segments)
    }
  })
  const last = (rows.length - 1) * segments
  for (let i = 1; i < segments - 1; i++) indices.push(0, i + 1, i, last, last + i, last + i + 1)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function elanPaint(geometry: THREE.BufferGeometry, color: string) {
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const position = geometry.getAttribute("position")
  const uvs: number[] = []
  for (let i = 0; i < position.count; i++) {
    const along = (position.getZ(i) - min.z) / (max.z - min.z)
    uvs.push(position.getX(i) > 0 ? 1 - along : along, position.getY(i))
  }
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2))
  const canvas = document.createElement("canvas")
  canvas.width = 2048
  canvas.height = 1024
  const ctx = canvas.getContext("2d")!
  const band = (from: number, to: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.fillRect(0, 1024 * (1 - to), 2048, 1024 * (to - from))
  }
  band(0, 1, color)
  band(0, 0.42, ivory)
  band(0.42, 0.53, gold)
  band(0.435, 0.442, ivory)
  band(0.508, 0.515, ivory)
  ctx.fillStyle = gold
  ctx.fillRect(650, 1024 * 0.47, 748, 1024 * 0.11)
  ctx.fillStyle = ivory
  ctx.font = "italic 900 76px Arial, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText("ELAN SPRINT", 1024, 1024 * 0.527, 700)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function OpenCockpit({ belt, windscreen, height }: { belt: number; windscreen: number; height: number }) {
  const rake = -0.62
  const rise = height - belt
  const slope = rise / Math.cos(rake)
  return (
    <>
      <Part size={[1.5, 0.1, 1.36]} pos={[0, belt + 0.005, windscreen - 0.78]} color="#101116" radius={0.05} />
      <Part size={[1.56, 0.17, 0.4]} pos={[0, belt + 0.07, windscreen - 1.6]} color="#1b1c22" radius={0.08} />
      <Part size={[1.44, 0.13, 0.2]} pos={[0, belt + 0.06, windscreen - 0.14]} color="#5b3a22" radius={0.05} />
      {[-0.37, 0.37].map(x => (
        <group key={x}>
          <Part size={[0.54, 0.34, 0.15]} pos={[x, belt + 0.11, windscreen - 1.24]} color="#24252c" radius={0.07} tilt={-0.2} />
          <Part size={[0.52, 0.1, 0.48]} pos={[x, belt + 0.05, windscreen - 0.95]} color="#24252c" radius={0.05} />
        </group>
      ))}
      <mesh position={[0.37, belt + 0.18, windscreen - 0.42]} rotation={[-0.35, 0, 0]}>
        <torusGeometry args={[0.17, 0.02, 10, 32]} /><meshStandardMaterial color={rubber} />
      </mesh>
      <group position={[0, belt + rise / 2, windscreen - 0.02 + Math.tan(rake) * rise / 2]} rotation={[rake, 0, 0]}>
        <mesh>
          <boxGeometry args={[1.5, slope, 0.02]} />
          <meshPhysicalMaterial color="#bcd6df" transparent opacity={0.36} roughness={0.05} clearcoat={1} />
        </mesh>
        <Part size={[1.6, 0.055, 0.06]} pos={[0, slope / 2, 0]} color={bright} radius={0.02} />
        {[-0.78, 0.78].map(x => <Part key={x} size={[0.055, slope, 0.06]} pos={[x, 0, 0]} color={bright} radius={0.02} />)}
      </group>
    </>
  )
}

export type WheelMotion = { steering: number; spin: number }

function Wheel({ side, motion, front, spinner }: { side: number; motion: RefObject<WheelMotion>; front: boolean; spinner: boolean }) {
  const wheel = useRef<THREE.Group>(null)
  useFrame(() => {
    if (wheel.current) wheel.current.rotation.set(motion.current.spin, front ? motion.current.steering : 0, 0, "YXZ")
  })
  return (
    <group ref={wheel}>
      <group rotation={[0, side * Math.PI / 2, 0]}>
        <mesh castShadow><torusGeometry args={[0.314, 0.088, 12, 42]} /><meshStandardMaterial color={rubber} roughness={0.69} /></mesh>
        <mesh position={[0, 0, 0.016]}><circleGeometry args={[0.292, 40]} /><meshStandardMaterial color="#282a32" /></mesh>
        <mesh position={[0, 0, 0.076]}><torusGeometry args={[0.266, 0.018, 8, 40]} /><meshStandardMaterial color={bright} metalness={0.65} roughness={0.18} /></mesh>
        {spinner && [0, 1, 2].map(i => (
          <mesh key={i} rotation={[0, 0, 2 * Math.PI * i / 3]} position={[-Math.sin(2 * Math.PI * i / 3) * 0.075, Math.cos(2 * Math.PI * i / 3) * 0.075, 0.1]}>
            <boxGeometry args={[0.05, 0.13, 0.035]} /><meshStandardMaterial color={bright} metalness={0.64} roughness={0.21} />
          </mesh>
        ))}
        {!spinner && Array.from({ length: 7 }, (_, i) => (
          <group key={i} rotation={[0, 0, 2 * Math.PI * i / 7]}>
            <mesh position={[0, 0.146, 0.065]} rotation={[0, 0, -0.13]}>
              <boxGeometry args={[0.045, 0.23, 0.035]} />
              <meshStandardMaterial color={bright} metalness={0.64} roughness={0.21} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0, 0.08]}><circleGeometry args={[0.082, 24]} /><meshStandardMaterial color="#242632" /></mesh>
        <mesh position={[0, 0, 0.085]}><circleGeometry args={[0.037, 20]} /><meshStandardMaterial color={bright} /></mesh>
      </group>
    </group>
  )
}

const ReplayCar = memo(function ReplayCar({ style, motion }: { style: string; motion: RefObject<WheelMotion> }) {
  const [family, length, height, centre, roofLength] = models[style as CarStyle] ?? models.FERRARI_RED
  const color = carColorForStyle(style)
  const mini = family === "hatch"
  const beetle = family === "beetle"
  const utility = family === "utility"
  const square = style === "LAND_ROVER_GREEN" || mini
  const supercar = family === "super"
  const roadster = family === "roadster"
  const roundLights = mini || beetle || style === "PORSCHE_YELLOW" || style === "BENTLEY_CREAM"
  const stripes = mini || style === "MUSTANG_BLUE"
  const end = length / 2
  const wheelbase = (square ? 0.69 : 0.61) * end
  const belt = utility ? square ? 1.21 : 1.06 : square || family === "classic" ? 1 : supercar || roadster ? 0.78 : 0.88
  const nose = belt * (supercar || roadster ? 0.66 : roundLights ? 0.84 : 0.9)
  const from = centre - roofLength / 2
  const to = centre + roofLength / 2
  const windscreen = to + (square ? 0.32 : 0.8)
  const tail = square || utility ? -end + 0.14 : Math.max(-end + 0.22, from - 0.83)
  const roof = mini ? ivory : utility || style === "TESLA_WHITE" || style === "MCLAREN_ORANGE" ? glass : color
  const body = useMemo(() => shell([
    [-end, 0.78, 0.26, belt * 0.92], [-end + 0.11, 0.94, 0.16, belt],
    [-wheelbase, 1, 0.14, belt + 0.09], [-0.65, 0.95, 0.13, belt + 0.035],
    [0.1, 0.94, 0.13, belt], [wheelbase, 0.99, 0.14, Math.max(0.9, belt + 0.045)],
    [end - 0.27, 0.925, 0.145, nose + 0.088], [end - 0.09, 0.847, 0.17, nose + 0.033], [end, 0.706, 0.22, nose - 0.052],
  ], beetle ? 0.72 : square ? 0.38 : 0.5), [end, belt, wheelbase, nose, beetle, square])
  const paint = useMemo(() => roadster ? elanPaint(body, color) : null, [roadster, body, color])
  useEffect(() => () => paint?.dispose(), [paint])
  const windows = useMemo(() => shell([
    [tail, 0.8, belt - 0.13, belt + 0.025], [from, 0.862, belt - 0.13, height - 0.14],
    [centre, 0.88, belt - 0.13, height - 0.015], [to, 0.84, belt - 0.13, height - 0.11],
    [windscreen, 0.76, belt - 0.125, belt + 0.015],
  ], square ? 0.28 : 0.55), [tail, belt, from, height, centre, to, windscreen, square])
  const canopy = useMemo(() => shell([
    [from - 0.04, 0.715, height - 0.17, height - 0.095], [from + 0.1, 0.772, height - 0.115, height - 0.017],
    [centre, 0.775, height - 0.08, height + 0.035], [to - 0.08, 0.737, height - 0.116, height - 0.016],
    [to + 0.025, 0.68, height - 0.122, height - 0.076],
  ], 0.57), [from, height, centre, to])

  return (
    <group scale={[roadster ? 8.6 : 9.8, 9.8, 9.8]}>
      <mesh castShadow geometry={body}><meshPhysicalMaterial color={paint ? "#ffffff" : color} map={paint} metalness={0.42} roughness={0.24} clearcoat={1} clearcoatRoughness={0.11} /></mesh>
      {roadster ? <OpenCockpit belt={belt} windscreen={windscreen} height={height} /> : (
        <>
          <mesh castShadow geometry={windows}><meshPhysicalMaterial color={glass} metalness={0.43} roughness={0.12} clearcoat={1} /></mesh>
          <mesh castShadow geometry={canopy}><meshPhysicalMaterial color={roof} metalness={0.26} roughness={0.19} clearcoat={1} /></mesh>
        </>
      )}
      {roadster && [end, -end].map(z => <Part key={z} size={[1.62, 0.13, 0.16]} pos={[0, 0.42, z]} color={gold} radius={0.06} />)}
      <Part size={[1.74, 0.085, length - 0.12]} pos={[0, 0.15, 0]} color={rubber} />
      <Part size={[supercar ? 1.27 : 0.87, supercar ? 0.14 : 0.32, 0.08]} pos={[0, nose * 0.605, end]} color={rubber} />
      <Part size={[1.46, 0.065, 0.12]} pos={[0, 0.21, end - 0.025]} color={supercar || utility ? rubber : roadster ? ivory : bright} />
      {utility && <Part size={[1.64, 0.14, 0.1]} pos={[0, 0.315, end - 0.047]} color={rubber} />}
      {style === "PORSCHE_YELLOW" && <Part size={[1.46, 0.052, 0.38]} pos={[0, height - 0.114, from - 0.09]} color={color} />}
      <Part size={[0.48, 0.145, 0.055]} pos={[0, 0.35, -end]} color="#ffc735" />
      <Part size={[1.66, 0.085, 0.13]} pos={[0, 0.2, -end]} color={bright} />
      {[-1, 1].map(side => (
        <group key={side}>
          {[-wheelbase, wheelbase].map(z => (
            <group key={z} position={[side * (roadster ? 0.915 : 0.975), roadster ? 0.35 : 0.397, z]} scale={roadster ? [1, 0.87, 0.87] : 1}>
              <mesh rotation={[0, side * Math.PI / 2, 0]} position={[side * 0.016, 0.015, 0]}>
                <torusGeometry args={[0.417, 0.03, 10, 36, Math.PI]} /><meshStandardMaterial color={roadster ? color : rubber} />
              </mesh>
              <Wheel motion={motion} front={z > 0} side={side} spinner={roadster} />
            </group>
          ))}
          <Part size={[0.04, 0.048, 0.21]} pos={[side * 0.944, belt - 0.15, -0.39]} color={bright} />
          <Part size={[0.05, 0.07, 2 * wheelbase - 0.75]} pos={[side * 0.965, 0.205, 0]} color={rubber} />
          <Part size={[0.24, 0.13, 0.16]} pos={[side * 0.976, belt + 0.08, windscreen - 0.22]} radius={0.06} color={roadster ? bright : mini ? ivory : color} />
          {!roadster && <Part size={[0.07, height - belt - 0.07, 0.078]} pos={[side * 0.845, (belt + height) / 2 - 0.04, centre]} color={rubber} />}
          {!roadster && [[to, windscreen], [from, tail]].map(([top, bottom]) => {
            const h = height - belt - 0.105
            return <Part key={top} size={[0.074, Math.hypot(h, bottom - top), 0.076]} pos={[side * 0.75, belt + h / 2, (top + bottom) / 2]} color={color} tilt={Math.atan2(top - bottom, h)} />
          })}
          {!roadster && <mesh position={[side * 0.663, nose * 0.82, end - 0.092]} scale={roundLights ? [0.158, utility ? 0.085 : 0.139, 0.121] : [0.209, 0.056, 0.136]}>
            <sphereGeometry args={[1, 24, 12]} /><meshStandardMaterial color={ivory} emissive="#fff5cf" emissiveIntensity={0.75} />
          </mesh>}
          <Part size={[0.34, 0.112, 0.068]} pos={[side * 0.64, belt * 0.72, -end]} color="#e10020" />
          <Part size={[0.13, 0.1, 0.12]} pos={[side * 0.6, 0.19, -end - 0.02]} color={rubber} />
          {utility && <Part size={[0.098, 0.104, 1.68]} pos={[side * 0.677, height - 0.056, centre]} color={rubber} />}
          {style === "BUGATTI_BLUE" && <Part size={[0.084, 0.5, 1.66]} pos={[side * 0.93, 0.48, 0.24]} color={ivory} radius={0.04} />}
          {stripes && <Part size={[0.128, 0.017, end - windscreen - 0.09]} pos={[side * 0.34, (nose + belt) / 2 + 0.055, (end + windscreen) / 2]} tilt={Math.atan2(belt - nose, end - windscreen)} color={ivory} />}
        </group>
      ))}
      {style === "LAMBORGHINI_BLACK" || style === "CORVETTE_RED" ? <Part size={[1.89, 0.07, 0.28]} pos={[0, belt + 0.22, -end + 0.08]} color={rubber} /> : null}
    </group>
  )
})

export default ReplayCar
