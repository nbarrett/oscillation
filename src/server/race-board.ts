import { type GameBounds, type AreaSize, areaSizeBounds } from "@/lib/area-size"
import { boundaryGridKeys } from "@/lib/deck-triggers"
import { type RoadSegment, buildRoadGraph, buildRoadNetwork, latLngToGridKey, isGridOutsideBounds } from "@/lib/road-data"
import { type RaceBoard, type RoadNode, type Post, distances, inlandDistances, postKey } from "@/lib/race"
import { type ObstructionColor } from "@/lib/card-decks"
import { POI_CATEGORIES, type PoiValidationResult } from "@/lib/poi-categories"
import { type OverpassElement, boardFeatures } from "@/server/overpass"
import { osRoadData } from "@/server/os-roads"

type Point = [number, number]
const grid = (p: Point) => latLngToGridKey(...p)

function network(roads: RoadSegment[], bounds: GameBounds) {
  const { compGrid, compNeighbours, graph, nodeComp } = buildRoadNetwork(buildRoadGraph(roads))
  const valid = compGrid.map(key => !isGridOutsideBounds(key, bounds))
  const types = new Map<string, Set<string>>()
  for (const road of roads) {
    for (const coord of road.coordinates) {
      const key = grid(coord)
      if (!types.has(key)) types.set(key, new Set())
      types.get(key)!.add(road.type)
    }
  }
  const nodes: RoadNode[] = compGrid.map((key, i) => ({
    key,
    links: valid[i] ? compNeighbours[i].filter(n => valid[n]) : [],
    exit: valid[i] && compNeighbours[i].some(n => !valid[n]) ? [...(types.get(key) ?? ["A"])].join("") : null,
  }))
  const junctions = new Set<number>()
  graph.edges.forEach((edges, i) => {
    if (edges.length >= 3) junctions.add(nodeComp[i])
  })
  return { nodes, junctions }
}

function separation(a: string, b: string) {
  const [x, y] = a.split("-").map(Number)
  const [u, v] = b.split("-").map(Number)
  return Math.hypot(x - u, y - v)
}

function transit(roads: RoadSegment[], places: { lat: number; lng: number }[], bounds: GameBounds) {
  const { nodes } = network(roads.map(r => ({ ...r, type: "A" })), bounds)
  const stops: Record<number, string> = {}
  for (const place of places) {
    const key = postKey(place)
    nodes.forEach((n, i) => {
      if (n.key === key && n.links.length) stops[i] = key
    })
  }
  return { nodes, stops }
}

function intersection(a: Point, b: Point, c: Point, d: Point): Point | null {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const ex = d[0] - c[0], ey = d[1] - c[1]
  const den = dx * ey - dy * ex
  if (!den) return null
  const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den
  const u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * dx, a[1] + t * dy] : null
}

function segments(points: Point[], visit: (a: Point, b: Point, cell: string) => void) {
  points.slice(1).forEach((b, i) => {
    const a = points[i]
    const [x, y] = a.map(n => Math.floor(n * 100))
    const [u, v] = b.map(n => Math.floor(n * 100))
    for (let j = Math.min(x, u); j <= Math.max(x, u); j++) {
      for (let k = Math.min(y, v); k <= Math.max(y, v); k++) visit(a, b, j + "/" + k)
    }
  })
}

function roadCrossings(roads: RoadSegment[], ways: OverpassElement[], keys: Set<string>, stations: Set<string>) {
  const cells = new Map<string, [Point, Point][]>()
  for (const r of roads) segments(r.coordinates, (a, b, cell) => {
    if (!cells.has(cell)) cells.set(cell, [])
    cells.get(cell)!.push([a, b])
  })
  const bridges = new Set(ways.filter(w => w.tags?.highway && w.tags.bridge === "yes").flatMap(w => coordinates(w).map(grid)))
  const crossings: Record<ObstructionColor, string[]> = { blue: [], yellow: [], green: [] }
  for (const way of ways) {
    const tags = way.tags ?? {}
    const color = tags.railway ? "green" : tags.waterway ? "blue" : "yellow"
    if (tags.route || tags.highway || tags.tunnel === "yes") continue
    segments(coordinates(way), (a, b, cell) => {
      for (const [c, d] of cells.get(cell) ?? []) {
        const point = intersection(a, b, c, d)
        if (!point) continue
        const key = grid(point)
        if (!keys.has(key) || color === "green" && (stations.has(key) || !(tags.bridge === "yes" || bridges.has(key)))) continue
        if (!crossings[color].includes(key)) crossings[color].push(key)
      }
    })
  }
  return crossings
}

function coordinates(way: OverpassElement): Point[] {
  return (way.geometry ?? []).filter(Boolean).map(p => [p.lat, p.lon])
}

function asRoad(way: OverpassElement): RoadSegment {
  return { id: way.id, type: "A", highway: way.tags?.route ?? "rail", coordinates: coordinates(way) }
}

async function prepareBoard(lat: number, lng: number, size: AreaSize) {
  const bounds = areaSizeBounds(lat, lng, size)
  const [data, { candidates, ways }] = await Promise.all([
    osRoadData({ south: bounds.south - 0.02, north: bounds.north + 0.02, west: bounds.west - 0.03, east: bounds.east + 0.03 }),
    boardFeatures(bounds),
  ])
  const roads = [...data.roads, ...ways.filter(w => w.tags?.route === "ferry").map(asRoad)]
  const { nodes, junctions } = network(roads, bounds)
  const centre = latLngToGridKey(lat, lng)
  const interior = nodes.map((_, i) => i).filter(i => nodes[i].links.length && !nodes[i].exit)
  const crossroads = interior.filter(i => junctions.has(i) && nodes[i].links.length >= 3)
  crossroads.sort((a, b) => {
    const cost = (n: number) => separation(nodes[n].key, centre) + (nodes[n].links.length < 4 ? 5000 : 0)
    return cost(a) - cost(b)
  })
  const start = crossroads[0]
  if (start == null) throw new Error("No A or B road crossroads in this area.")
  const connected = distances(nodes, [start])
  nodes.forEach((node, i) => { if (!connected.has(i)) node.links = [] })
  const inland = inlandDistances(nodes, [start])
  const keys = new Set([...connected.keys()].map(i => nodes[i].key))
  const toJunction = distances(nodes, [...junctions])
  const finish = interior.filter(i => nodes[i].key !== nodes[start].key && inland.has(i) && nodes[i].links.length === 2 && !junctions.has(i))
    .sort((a, b) => {
      const cost = (i: number) => Math.abs((connected.get(i) ?? 0) - 5) - (toJunction.get(i) ?? 0)
      return cost(a) - cost(b)
    })[0]
  if (finish == null) throw new Error("No connected finishing straight in this area.")
  const exits = new Set(nodes.filter(n => n.exit).map(n => n.key))
  const excluded = new Set([nodes[start].key, nodes[finish].key, ...exits])
  const possible = new Set(interior.filter(i => inland.has(i) && nodes[i].links.length > 1).map(i => nodes[i].key))
  const eligible = candidates.filter(p => possible.has(postKey(p)) && !excluded.has(postKey(p)))
  const railway = transit(ways.filter(w => w.tags?.railway === "rail").map(asRoad), data.railwayStations, bounds)
  const motorway = transit(data.motorways, data.motorwayJunctions, bounds)
  const stations = new Set([...data.motorwayJunctions, ...data.railwayStations].map(postKey))
  const board: RaceBoard = {
    nodes, start, finish, railway, motorway,
    perimeter: boundaryGridKeys(bounds),
    crossings: roadCrossings(roads, ways, keys, stations),
  }
  const counts = { tower: 0, spire: 0, phone: 0, school: 0, pub: 0 }
  for (const p of eligible) counts[p.category]++
  const missing = POI_CATEGORIES.filter(c => !counts[c])
  const validation: PoiValidationResult = {
    valid: !!choosePosts(eligible), counts, missing, insufficient: [],
    hasRailway: !!Object.keys(railway.stops).length, hasMotorway: !!Object.keys(motorway.stops).length, onABRoad: true,
  }
  return { board, candidates: eligible, validation }
}

function selectionFor(candidates: Post[], selected: Post[], randomise: boolean) {
  const keys = new Map(candidates.map(p => [p, postKey(p)]))
  const square = (post: Post) => keys.get(post) ?? postKey(post)
  const taken = new Set(selected.map(postKey))
  const remaining = POI_CATEGORIES.filter(cat => !selected.some(p => p.category === cat))
  const pools = remaining.map(cat => {
    const pool = candidates.filter(p => p.category === cat && !taken.has(square(p)))
    const offset = randomise ? Math.floor(Math.random() * pool.length) : 0
    return [...new Map([...pool.slice(offset), ...pool.slice(0, offset)].map(p => [square(p), p])).values()]
  }).sort((a, b) => a.length - b.length)
  function complete(fixed: Post | null) {
    const result = [...selected]
    const used = new Set(taken)
    if (fixed) {
      used.add(square(fixed))
      result.push(fixed)
    }
    function place(index: number): boolean {
      if (index === pools.length) return true
      if (fixed && pools[index][0]?.category === fixed.category) return place(index + 1)
      const options = pools[index].filter(p => !used.has(square(p)))
      const preferred = new Set(randomise ? options.filter(p => [...used].every(key => separation(key, square(p)) >= 3000)) : [])
      for (const post of [...preferred, ...options.filter(p => !preferred.has(p))]) {
        result.push(post)
        used.add(square(post))
        if (place(index + 1)) return true
        result.pop()
        used.delete(square(post))
      }
      return false
    }
    return place(0) ? result : null
  }
  return { complete, square, taken }
}

export function choosePosts(candidates: Post[], selected: Post[] = []): Post[] | null {
  const result = selectionFor(candidates, selected, true).complete(null)
  return result ? POI_CATEGORIES.map(category => result.find(p => p.category === category)!) : null
}

export function nextPostChoices(candidates: Post[], selected: Post[]) {
  const category = POI_CATEGORIES[selected.length]
  if (!category) return []
  const { complete, square, taken } = selectionFor(candidates, selected, false)
  const solution = complete(null)
  if (!solution) return []
  const competing = new Set(solution.filter(p => p.category !== category).map(square))
  const allowed = new Map<string, boolean>()
  return candidates.filter(post => {
    if (post.category !== category) return false
    const key = square(post)
    if (taken.has(key)) return false
    if (!competing.has(key)) return true
    if (!allowed.has(key)) allowed.set(key, !!complete(post))
    return allowed.get(key)
  })
}

const prepared = new Map<string, { at: number; promise: ReturnType<typeof prepareBoard> }>()

export function raceBoard(lat: number, lng: number, size: AreaSize) {
  const key = latLngToGridKey(lat, lng) + "/" + size
  const entry = prepared.get(key)
  if (entry && Date.now() - entry.at < 600000) return entry.promise
  const promise = prepareBoard(lat, lng, size).catch(error => {
    prepared.delete(key)
    throw error
  })
  if (prepared.size >= 10) prepared.delete(prepared.keys().next().value!)
  prepared.set(key, { at: Date.now(), promise })
  return promise
}
