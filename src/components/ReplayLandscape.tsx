"use client"

import { memo, useMemo, useEffect } from "react"
import * as THREE from "three"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import { useThree } from "@react-three/fiber"

function studioLighting(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
  const room = new RoomEnvironment()
  const generator = new THREE.PMREMGenerator(gl)
  const environment = generator.fromScene(room, 0.04)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.72
  room.dispose()
  generator.dispose()
  return () => {
    scene.environment = null
    environment.dispose()
  }
}

export function StudioReflections() {
  const { gl, scene } = useThree()
  useEffect(() => studioLighting(gl, scene), [gl, scene])
  return null
}

const geometries = {
  leaf: () => new THREE.IcosahedronGeometry(1, 1),
  cone: () => new THREE.ConeGeometry(1, 1, 8),
  trunk: () => new THREE.CylinderGeometry(0.65, 1, 1, 7),
  block: () => new THREE.BoxGeometry(),
  roof: () => new THREE.CylinderGeometry(1, 1, 1, 3, 1, false, 0),
}

type Shape = keyof typeof geometries
type Instance = { matrix: THREE.Matrix4; color: THREE.Color }

function landscape(curve: THREE.CatmullRomCurve3) {
  const batches = new Map<Shape, Instance[]>()
  const length = curve.getLength()
  const path = curve.getSpacedPoints(Math.ceil(length / 6))
  let seed = Math.round(curve.points[0].x * 503 + curve.points[0].z * 101)
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const sample = (items: string[]) => items[Math.floor(random() * items.length)]
  const plants = ["#386939", "#769243", "#2f593b", "#477638", "#56823c", "#939947"]
  const slate = ["#544d50", "#7f4132", "#805d45", "#405364", "#536681"]
  const reserved: { x: number; z: number; radius: number }[] = []
  const place = (x: number, z: number, radius: number) => {
    if (path.some(p => Math.hypot(x - p.x, z - p.z) < 24 + radius)) return false
    if (reserved.some(p => Math.hypot(x - p.x, z - p.z) < p.radius + radius)) return false
    reserved.push({ x, z, radius })
    return true
  }
  const add = (shape: Shape, color: string, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0, tilt = 0) => {
    const object = new THREE.Object3D()
    object.position.set(x, y, z)
    object.scale.set(w, h, d)
    object.rotation.set(tilt, angle, 0, "YXZ")
    object.updateMatrix()
    if (!batches.has(shape)) batches.set(shape, [])
    batches.get(shape)!.push({ matrix: object.matrix, color: new THREE.Color(color) })
  }
  const tree = (x: number, z: number) => {
    const size = 2.5 + random() * 4.4
    if (!place(x, z, size * 0.82)) return
    const leaf = sample(plants)
    add("trunk", "#70533a", x, size * 0.8, z, size * 0.15, size * 1.6, size * 0.15)
    if (random() < 0.22) {
      for (let level = 0; level < 3; level++) {
        const r = size * (1 - level * 0.18)
        add("cone", "#2f6145", x, size * (1.64 + level * 0.59), z, r, size * 1.8, r)
      }
    } else {
      for (let n = 0; n < 5; n++) {
        const angle = Math.PI * n / 2
        const r = size * (0.59 + random() * 0.16)
        add("leaf", n === 4 ? sample(plants) : leaf, x + Math.sin(angle) * size * 0.45, (n === 4 ? 2.3 : 1.62) * size, z + Math.cos(angle) * size * 0.44, r, r * 1.22, r, random())
      }
    }
  }
  const house = (x: number, z: number) => {
    if (!place(x, z, 12)) return
    const stone = sample(["#f3dcb3", "#ffefd3", "#d7c4a4", "#e6b094"])
    const h = random() > 0.45 ? 9 : 6
    add("block", stone, x, h / 2, z, 16, h, 10)
    const roof = sample(slate)
    for (const side of [-1, 1]) {
      add("block", roof, x, h + 2.1, z + side * 2.9, 17.9, 0.85, 7.6, 0, side * 0.68)
      for (const offset of [-5, 5]) {
        add("block", "#334357", x + offset, h - 2.4, z + 5.04 * side, 2.1, 2.45, 0.25)
        add("block", "#fcf5e5", x + offset, h - 2.4, z + 5.2 * side, 0.18, 2.45, 0.12)
      }
      add("block", "#285267", x, 2.1, z + 5.1 * side, 2.6, 4.2, 0.22)
    }
    add("roof", stone, x, h + 1.45, z, 5.7, 15.9, 2.88, Math.PI / 2, Math.PI / 2)
    add("block", "#a75b3c", x + 5, h + 4.4, z + 0.4, 2, 5.5, 2)
    add("block", "#66382b", x + 5, h + 7.15, z + 0.4, 2.4, 0.65, 2.4)
  }
  for (let i = 0; i < length + 180; i += 66) {
    const origin = curve.getPointAt(Math.min(i / length, 1))
    const theta = random() * Math.PI * 2
    const x = origin.x + Math.sin(theta) * (55 + random() * 98)
    const z = origin.z + Math.cos(theta) * (55 + random() * 98)
    for (let n = 0; n < 4; n++) house(x + n % 2 * 27, z + Math.floor(n / 2) * 28)
  }
  for (let i = 0; i < length + 400; i += 3.5) {
    const origin = curve.getPointAt(random())
    const theta = random() * Math.PI * 2
    const distance = 32 + 197 * random()
    const x = origin.x + Math.sin(theta) * distance
    const z = origin.z + Math.cos(theta) * distance
    for (let j = 0; j < 7; j++) tree(x + random() * 32 - 16, z + random() * 32 - 16)
  }
  for (let i = 0; i < length; i += 12) {
    const t = i / length
    const point = curve.getPointAt(t)
    const tangent = curve.getTangentAt(t)
    for (const side of [-1, 1]) {
      const x = point.x + tangent.z * 22 * side
      const z = point.z - tangent.x * 22 * side
      if (path.some(p => Math.hypot(x - p.x, z - p.z) < 19)) continue
      if (random() < 0.6) add("block", "#dfd3af", x, 1.25, z, 1.8, 2.5, 11.2, Math.atan2(tangent.x, tangent.z))
      else add("leaf", sample(plants), x, 1, z, 2.5, 2.1, 2.8)
    }
  }
  return [...batches].map(([shape, items]) => {
    const geometry = geometries[shape]()
    const material = new THREE.MeshStandardMaterial({ roughness: 0.88, flatShading: true })
    const mesh = new THREE.InstancedMesh(geometry, material, items.length)
    items.forEach((item, index) => {
      mesh.setMatrixAt(index, item.matrix)
      mesh.setColorAt(index, item.color)
    })
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    return mesh
  })
}

export const ReplayLandscape = memo(function ReplayLandscape({ curve }: { curve: THREE.CatmullRomCurve3 }) {
  const meshes = useMemo(() => landscape(curve), [curve])
  useEffect(() => () => {
    for (const mesh of meshes) {
      mesh.geometry.dispose()
      if (!Array.isArray(mesh.material)) mesh.material.dispose()
      mesh.dispose()
    }
  }, [meshes])
  return <>{meshes.map(mesh => <primitive key={mesh.uuid} object={mesh} />)}</>
})
