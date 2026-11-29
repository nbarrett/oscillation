import proj4 from "proj4";
import { log } from "@/lib/utils";
import { type GameBounds } from "@/lib/area-size";

const BNG = "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs";

interface BngBox {
  minE: number
  maxE: number
  minN: number
  maxN: number
}

let pathfindingBox: BngBox | null = null
const neighborArrayCache = new Map<string, string[]>()

function bngBoxFromBounds(gameBounds: GameBounds): BngBox {
  const corners = gameBounds.corners.map((c) => {
    const [easting, northing] = proj4("EPSG:4326", BNG, [c.lng, c.lat])
    return [easting, northing] as [number, number]
  })
  return {
    minE: Math.floor(Math.min(...corners.map(([ce]) => ce)) / 1000) * 1000 + 500,
    maxE: Math.floor(Math.max(...corners.map(([ce]) => ce)) / 1000) * 1000 + 500,
    minN: Math.floor(Math.min(...corners.map(([, cn]) => cn)) / 1000) * 1000 + 500,
    maxN: Math.floor(Math.max(...corners.map(([, cn]) => cn)) / 1000) * 1000 + 500,
  }
}

export function isGridOutsideBounds(gridKey: string, gameBounds: GameBounds | null): boolean {
  const box = gameBounds ? bngBoxFromBounds(gameBounds) : pathfindingBox
  if (!box) return false
  const dash = gridKey.indexOf("-")
  const e = Number(gridKey.slice(0, dash)) + 500
  const n = Number(gridKey.slice(dash + 1)) + 500
  return e < box.minE || e > box.maxE || n < box.minN || n > box.maxN
}

export interface RoadSegment {
  id: number;
  type: 'A' | 'B' | 'M';
  highway: string;
  ref?: string;
  coordinates: [number, number][];
}

export function classifyRoadType(highway: string, ref?: string | null): "A" | "B" | "M" | null {
  if (highway === "motorway" || highway === "motorway_link") return "M"

  const refUpper = (ref ?? "").trim().toUpperCase()
  if (/^A\d/.test(refUpper)) return "A"
  if (/^B\d/.test(refUpper)) return "B"
  if (/^M\d/.test(refUpper)) return "M"

  if (highway === "trunk" || highway === "trunk_link" || highway === "primary" || highway === "primary_link") return "A"
  if (
    highway === "secondary" ||
    highway === "secondary_link" ||
    highway === "tertiary" ||
    highway === "tertiary_link" ||
    highway === "unclassified"
  ) {
    return "B"
  }
  return null
}

export interface MotorwayJunction {
  id: number;
  lat: number;
  lng: number;
  ref?: string;
}

export interface RailwayStation {
  id: number;
  lat: number;
  lng: number;
  name?: string;
}

export interface RoadDataCache {
  bounds: {
    south: number;
    west: number;
    north: number;
    east: number;
  };
  roads: RoadSegment[];
  motorways: RoadSegment[];
  gridSquaresWithRoads: Set<string>;
  gridSquaresWithABRoads: Set<string>;
  gridSquaresWithARoads: Set<string>;
  gridSquaresWithBRoads: Set<string>;
  gridAdjacency: Map<string, Set<string>>;
  motorwayJunctions: MotorwayJunction[];
  railwayStations: RailwayStation[];
  timestamp: number;
}

const STORAGE_KEY = "oscillation-road-data-v5";
const STORAGE_MAX_AGE = 24 * 60 * 60 * 1000;

let roadDataCache: RoadDataCache | null = null;
const roadDataListeners: Array<() => void> = [];
let roadGraph: RoadGraph | null = null;
let roadDataStatusCallback: ((status: "loading" | "loaded" | "error") => void) | null = null;

export function setRoadDataStatusCallback(cb: (status: "loading" | "loaded" | "error") => void): void {
  roadDataStatusCallback = cb;
}

export function setPathfindingBounds(bounds: GameBounds | null): void {
  pathfindingBox = bounds ? bngBoxFromBounds(bounds) : null
}

export function onRoadDataReady(callback: () => void): () => void {
  if (roadDataCache) {
    callback();
    return () => {};
  }
  roadDataListeners.push(callback);
  return () => {
    const idx = roadDataListeners.indexOf(callback);
    if (idx >= 0) roadDataListeners.splice(idx, 1);
  };
}

function notifyRoadDataListeners() {
  for (const cb of roadDataListeners.splice(0)) {
    cb();
  }
}

function serializeAdjacency(adj: Map<string, Set<string>>): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  adj.forEach((neighbors, key) => {
    result[key] = Array.from(neighbors);
  });
  return result;
}

function isCardinalNeighbor(keyA: string, keyB: string): boolean {
  const [eA, nA] = keyA.split("-").map(Number);
  const [eB, nB] = keyB.split("-").map(Number);
  const de = Math.abs(eA - eB);
  const dn = Math.abs(nA - nB);
  return de + dn === 1000;
}

function deserializeAdjacency(obj: Record<string, string[]> | undefined): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  if (!obj) return result;
  for (const [key, neighbors] of Object.entries(obj)) {
    const cardinal = neighbors.filter(n => isCardinalNeighbor(key, n));
    if (cardinal.length > 0) {
      result.set(key, new Set(cardinal));
    }
  }
  return result;
}

function compactSegments(segments: RoadSegment[]): RoadSegment[] {
  return segments.map(segment => ({
    ...segment,
    coordinates: segment.coordinates.map(([lat, lng]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5] as [number, number]),
  }));
}

function isQuotaExceeded(e: unknown): boolean {
  return e instanceof DOMException && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED");
}

function saveToStorage(cache: RoadDataCache): void {
  try {
    const serializable = {
      bounds: cache.bounds,
      roads: compactSegments(cache.roads),
      motorways: compactSegments(cache.motorways),
      gridSquaresWithRoads: Array.from(cache.gridSquaresWithRoads),
      gridSquaresWithABRoads: Array.from(cache.gridSquaresWithABRoads),
      gridSquaresWithARoads: Array.from(cache.gridSquaresWithARoads),
      gridSquaresWithBRoads: Array.from(cache.gridSquaresWithBRoads),
      gridAdjacency: serializeAdjacency(cache.gridAdjacency),
      motorwayJunctions: cache.motorwayJunctions,
      railwayStations: cache.railwayStations,
      timestamp: cache.timestamp,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch (e) {
    if (isQuotaExceeded(e)) {
      localStorage.removeItem(STORAGE_KEY);
      log.warn("Road data too large to cache in local storage; it will be fetched again next visit");
      return;
    }
    log.error("Failed to save road data to storage:", e);
  }
}

function loadFromStorage(): RoadDataCache | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.timestamp > STORAGE_MAX_AGE || !parsed.gridAdjacency) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (!parsed.gridSquaresWithARoads || !parsed.gridSquaresWithBRoads || !parsed.motorwayJunctions || !parsed.railwayStations) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    const gridSquaresWithRoads = new Set<string>(parsed.gridSquaresWithRoads);
    const cache: RoadDataCache = {
      bounds: parsed.bounds,
      roads: parsed.roads ?? [],
      motorways: parsed.motorways ?? [],
      gridSquaresWithRoads: gridSquaresWithRoads,
      gridSquaresWithABRoads: new Set<string>(parsed.gridSquaresWithABRoads ?? []),
      gridSquaresWithARoads: new Set(parsed.gridSquaresWithARoads),
      gridSquaresWithBRoads: new Set(parsed.gridSquaresWithBRoads),
      gridAdjacency: deserializeAdjacency(parsed.gridAdjacency),
      motorwayJunctions: parsed.motorwayJunctions,
      railwayStations: parsed.railwayStations,
      timestamp: parsed.timestamp,
    };
    if (cache.gridSquaresWithABRoads.size === 0 && cache.roads.length > 0) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (cache.motorways.length === 0) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return cache;
  } catch (e) {
    log.error("Failed to load road data from storage:", e);
    return null;
  }
}

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

const OVERPASS_ATTEMPT_TIMEOUT_MS = 20000;
const SERVER_ROADS_TIMEOUT_MS = 45000;
const SERVER_ROADS_ATTEMPTS = 3;
const FULL_AREA_TIMEOUT_MS = 180000;
const CORE_RADIUS_KM = 6;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function queryOverpassWithRetry(
  options: RequestInit,
  signal: AbortSignal,
  maxRetries: number = 3
): Promise<Response> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal.aborted) throw signal.reason;
    const url = OVERPASS_ENDPOINTS[attempt % OVERPASS_ENDPOINTS.length]!;
    try {
      const attemptSignal = AbortSignal.any([signal, AbortSignal.timeout(OVERPASS_ATTEMPT_TIMEOUT_MS)]);
      const response = await fetch(url, { ...options, signal: attemptSignal });
      if ([429, 502, 503, 504].includes(response.status) && attempt < maxRetries) {
        const delay = Math.pow(2, attempt + 1) * 1000;
        log.info(`Overpass API returned ${response.status}, retrying in ${delay / 1000}s (attempt ${attempt + 1}/${maxRetries})`);
        await sleep(delay, signal);
        continue;
      }
      return response;
    } catch (err) {
      if (signal.aborted) throw signal.reason;
      if (attempt < maxRetries) {
        const delay = Math.pow(2, attempt + 1) * 1000;
        log.info(`Overpass API fetch failed (${err instanceof Error ? err.name : "unknown"}), retrying in ${delay / 1000}s`);
        await sleep(delay, signal);
        continue;
      }
      throw err;
    }
  }
  throw new Error("Overpass API: max retries exceeded");
}

interface RoadQueryResult {
  roads: RoadSegment[];
  motorways: RoadSegment[];
  motorwayJunctions: MotorwayJunction[];
  railwayStations: RailwayStation[];
}

async function queryServerForRoads(
  south: number,
  west: number,
  north: number,
  east: number,
  signal: AbortSignal,
  timeoutMs: number
): Promise<RoadQueryResult> {
  const params = new URLSearchParams({
    south: south.toFixed(5),
    west: west.toFixed(5),
    north: north.toFixed(5),
    east: east.toFixed(5),
  });
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  const response = await fetch(`/api/roads?${params.toString()}`, { signal: requestSignal });
  if (!response.ok) {
    throw new Error(`Road data server returned ${response.status}`);
  }
  const data = await withAbort(response.json() as Promise<RoadQueryResult>, signal);
  if (!Array.isArray(data.roads) || data.roads.length === 0) {
    throw new Error("Road data server returned no roads");
  }
  return data;
}

async function queryRoads(
  south: number,
  west: number,
  north: number,
  east: number,
  signal: AbortSignal,
  timeoutMs: number = SERVER_ROADS_TIMEOUT_MS
): Promise<RoadQueryResult> {
  for (let attempt = 1; attempt <= SERVER_ROADS_ATTEMPTS; attempt++) {
    try {
      return await queryServerForRoads(south, west, north, east, signal, timeoutMs);
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      if (attempt === SERVER_ROADS_ATTEMPTS) {
        log.warn("Road data server failed, falling back to Overpass:", error);
        break;
      }
      log.warn(`Road data server failed (attempt ${attempt}/${SERVER_ROADS_ATTEMPTS}), retrying:`, error);
      await withAbort(new Promise((resolve) => setTimeout(resolve, 2000 * attempt)), signal);
    }
  }
  return queryOverpassForRoads(south, west, north, east, signal);
}

async function queryOverpassForRoads(
  south: number,
  west: number,
  north: number,
  east: number,
  signal: AbortSignal
): Promise<RoadQueryResult> {
  const query = `
    [out:json][timeout:30];
    (
      way["highway"="motorway"](${south},${west},${north},${east});
      way["highway"="motorway_link"](${south},${west},${north},${east});
      way["highway"="trunk"](${south},${west},${north},${east});
      way["highway"="trunk_link"](${south},${west},${north},${east});
      way["highway"="primary"](${south},${west},${north},${east});
      way["highway"="primary_link"](${south},${west},${north},${east});
      way["highway"="secondary"](${south},${west},${north},${east});
      way["highway"="secondary_link"](${south},${west},${north},${east});
      way["highway"="tertiary"](${south},${west},${north},${east});
      way["highway"="tertiary_link"](${south},${west},${north},${east});
      way["highway"="unclassified"](${south},${west},${north},${east});
      node["highway"="motorway_junction"](${south},${west},${north},${east});
      node["railway"="station"](${south},${west},${north},${east});
    );
    out body;
    >;
    out skel qt;
  `;

  const response = await queryOverpassWithRetry({
    method: 'POST',
    body: `data=${encodeURIComponent(query)}`,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  }, signal, 1);

  if (!response.ok) {
    throw new Error(`Overpass API error: ${response.status}`);
  }

  const text = await withAbort(response.text(), signal);
  if (text.trimStart().startsWith("<")) {
    throw new Error("Overpass API returned XML instead of JSON");
  }

  const data = JSON.parse(text);

  const nodes: Map<number, [number, number]> = new Map();
  for (const element of data.elements) {
    if (element.type === 'node') {
      nodes.set(element.id, [element.lat, element.lon]);
    }
  }

  const roads: RoadSegment[] = [];
  const motorways: RoadSegment[] = [];
  const motorwayJunctions: MotorwayJunction[] = [];
  const railwayStations: RailwayStation[] = [];

  for (const element of data.elements) {
    if (element.type === 'node' && element.tags) {
      if (element.tags.highway === 'motorway_junction') {
        motorwayJunctions.push({
          id: element.id,
          lat: element.lat,
          lng: element.lon,
          ref: element.tags.ref,
        });
      } else if (element.tags.railway === 'station') {
        railwayStations.push({
          id: element.id,
          lat: element.lat,
          lng: element.lon,
          name: element.tags.name,
        });
      }
    }

    if (element.type === 'way' && element.tags?.highway) {
      const highway = element.tags.highway;
      const roadType = classifyRoadType(highway, element.tags.ref);

      if (roadType && element.nodes) {
        const coordinates: [number, number][] = [];
        for (const nodeId of element.nodes) {
          const coord = nodes.get(nodeId);
          if (coord) {
            coordinates.push(coord);
          }
        }

        if (coordinates.length > 0) {
          const segment: RoadSegment = {
            id: element.id,
            type: roadType,
            highway,
            ref: element.tags.ref,
            coordinates,
          };
          if (roadType === 'M') {
            motorways.push(segment);
          } else {
            roads.push(segment);
          }
        }
      }
    }
  }

  return { roads, motorways, motorwayJunctions, railwayStations };
}

export function gridKeyToLatLng(gridKey: string): [number, number] {
  const [e, n] = gridKey.split("-").map(Number);
  const [lng, lat] = proj4(BNG, "EPSG:4326", [e + 500, n + 500]);
  return [lat, lng];
}

interface RoadGraph {
  coords: [number, number][];
  grids: string[];
  edges: Array<Array<[number, number]>>;
  gridNodes: Map<string, number[]>;
}

const NODE_PRECISION = 5;
const ENDPOINT_SNAP_METRES = 25;
const SNAP_CELL_DEGREES = 0.0005;
const MAX_EDGE_METRES = 150;
const HOP_PENALTY = 8;
const HOP_COST_METRES = 600;

function metresBetween(a: [number, number], b: [number, number]): number {
  const dLat = (b[0] - a[0]) * 111320;
  const dLng = (b[1] - a[1]) * 111320 * Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

function addEdge(graph: RoadGraph, a: number, b: number) {
  if (a === b) return;
  if (graph.edges[a].some(([to]) => to === b)) return;
  const weight = metresBetween(graph.coords[a], graph.coords[b]);
  graph.edges[a].push([b, weight]);
  graph.edges[b].push([a, weight]);
}

function snapCellKey(lat: number, lng: number): string {
  return `${Math.floor(lat / SNAP_CELL_DEGREES)}:${Math.floor(lng / SNAP_CELL_DEGREES)}`;
}

function buildRoadGraph(roads: RoadSegment[]): RoadGraph {
  const graph: RoadGraph = { coords: [], grids: [], edges: [], gridNodes: new Map() };
  const nodeIds = new Map<string, number>();
  const nodeRoads: Array<Set<number>> = [];
  const endpoints: Array<{ node: number; road: number }> = [];

  const nodeFor = (coord: [number, number], roadIdx: number): number => {
    const key = `${coord[0].toFixed(NODE_PRECISION)},${coord[1].toFixed(NODE_PRECISION)}`;
    let id = nodeIds.get(key);
    if (id === undefined) {
      id = graph.coords.length;
      nodeIds.set(key, id);
      graph.coords.push(coord);
      const grid = latLngToGridKey(coord[0], coord[1]);
      graph.grids.push(grid);
      graph.edges.push([]);
      nodeRoads.push(new Set());
      const list = graph.gridNodes.get(grid);
      if (list) list.push(id);
      else graph.gridNodes.set(grid, [id]);
    }
    nodeRoads[id].add(roadIdx);
    return id;
  };

  roads.forEach((road, roadIdx) => {
    if (road.type !== "A" && road.type !== "B") return;
    let previous: number | null = null;
    road.coordinates.forEach((coord, index) => {
      const id = nodeFor(coord, roadIdx);
      if (previous !== null) {
        const from = graph.coords[previous];
        const pieces = Math.ceil(metresBetween(from, coord) / MAX_EDGE_METRES);
        let last = previous;
        for (let step = 1; step < pieces; step++) {
          const t = step / pieces;
          const mid = nodeFor([from[0] + (coord[0] - from[0]) * t, from[1] + (coord[1] - from[1]) * t], roadIdx);
          addEdge(graph, last, mid);
          last = mid;
        }
        addEdge(graph, last, id);
      }
      previous = id;
      if (index === 0 || index === road.coordinates.length - 1) {
        endpoints.push({ node: id, road: roadIdx });
      }
    });
  });

  const cells = new Map<string, number[]>();
  graph.coords.forEach(([lat, lng], id) => {
    const key = snapCellKey(lat, lng);
    const list = cells.get(key);
    if (list) list.push(id);
    else cells.set(key, [id]);
  });

  for (const { node, road } of endpoints) {
    if (graph.edges[node].length > 1 || nodeRoads[node].size > 1) continue;
    const [lat, lng] = graph.coords[node];
    const cellLat = Math.floor(lat / SNAP_CELL_DEGREES);
    const cellLng = Math.floor(lng / SNAP_CELL_DEGREES);
    let best = -1;
    let bestDist = ENDPOINT_SNAP_METRES;
    for (let dLat = -1; dLat <= 1; dLat++) {
      for (let dLng = -1; dLng <= 1; dLng++) {
        for (const other of cells.get(`${cellLat + dLat}:${cellLng + dLng}`) ?? []) {
          if (other === node || nodeRoads[other].has(road)) continue;
          const dist = metresBetween(graph.coords[node], graph.coords[other]);
          if (dist < bestDist) {
            bestDist = dist;
            best = other;
          }
        }
      }
    }
    if (best >= 0) addEdge(graph, node, best);
  }

  return graph;
}

function ensureRoadGraph(): RoadGraph | null {
  if (!roadDataCache) return null;
  if (!roadGraph) roadGraph = buildRoadGraph(roadDataCache.roads);
  return roadGraph;
}

function nearestNodeInGrids(graph: RoadGraph, point: [number, number], grids: Iterable<string>): number {
  let best = -1;
  let bestDist = Infinity;
  for (const grid of grids) {
    for (const id of graph.gridNodes.get(grid) ?? []) {
      const dist = metresBetween(point, graph.coords[id]);
      if (dist < bestDist) {
        bestDist = dist;
        best = id;
      }
    }
  }
  return best;
}

function routeWithinGrids(
  graph: RoadGraph,
  startNode: number,
  targetGrid: string,
  allowed: Set<string>,
  allowHops: boolean
): number[] | null {
  const targetCentre = gridKeyToLatLng(targetGrid);
  const target = graph.gridNodes.get(targetGrid)?.length
    ? graph.gridNodes.get(targetGrid)!
    : hopGrids(targetGrid).flatMap(grid => graph.gridNodes.get(grid) ?? []);
  if (target.length === 0) return null;
  const targetCost = new Map<number, number>();
  for (const id of target) {
    targetCost.set(id, metresBetween(graph.coords[id], targetCentre));
  }

  const dist = new Map<number, number>([[startNode, 0]]);
  const prev = new Map<number, number>();
  const heap: Array<[number, number]> = [[0, startNode]];
  const push = (item: [number, number]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heap.length && heap[left][0] < heap[smallest][0]) smallest = left;
        if (right < heap.length && heap[right][0] < heap[smallest][0]) smallest = right;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };

  let bestTarget = -1;
  let bestScore = Infinity;
  while (heap.length > 0) {
    const [d, node] = pop();
    if (d > (dist.get(node) ?? Infinity)) continue;
    if (d >= bestScore) break;
    const centreCost = targetCost.get(node);
    if (centreCost !== undefined && d + centreCost * 2 < bestScore) {
      bestScore = d + centreCost * 2;
      bestTarget = node;
    }
    const relax = (next: number, weight: number) => {
      const nd = d + weight;
      if (nd < (dist.get(next) ?? Infinity)) {
        dist.set(next, nd);
        prev.set(next, node);
        push([nd, next]);
      }
    };
    for (const [next, weight] of graph.edges[node]) {
      if (allowed.has(graph.grids[next])) relax(next, weight);
    }
    if (allowHops) {
      for (const grid of hopGrids(graph.grids[node])) {
        if (!allowed.has(grid)) continue;
        for (const next of graph.gridNodes.get(grid) ?? []) {
          if (next !== node) relax(next, metresBetween(graph.coords[node], graph.coords[next]) * HOP_PENALTY + HOP_COST_METRES);
        }
      }
    }
  }

  if (bestTarget < 0) return null;
  const route = [bestTarget];
  let current = bestTarget;
  while (current !== startNode) {
    current = prev.get(current)!;
    route.push(current);
  }
  return route.reverse();
}

function hopGrids(grid: string): string[] {
  const [e, n] = grid.split("-").map(Number);
  return [grid, `${e + 1000}-${n}`, `${e - 1000}-${n}`, `${e}-${n + 1000}`, `${e}-${n - 1000}`];
}

function withNeighbourRing(grids: string[]): Set<string> {
  const result = new Set<string>();
  for (const grid of grids) {
    const [e, n] = grid.split("-").map(Number);
    for (let de = -1000; de <= 1000; de += 1000) {
      for (let dn = -1000; dn <= 1000; dn += 1000) {
        result.add(`${e + de}-${n + dn}`);
      }
    }
  }
  return result;
}

export function nearestRoadPosition(lat: number, lng: number): [number, number] | null {
  const graph = ensureRoadGraph();
  if (!graph) return null;
  const node = nearestNodeInGrids(graph, [lat, lng], [latLngToGridKey(lat, lng)]);
  return node >= 0 ? graph.coords[node] : null;
}

export function roadPathThroughGrids(
  startPos: [number, number],
  gridKeys: string[]
): [number, number][] {
  if (gridKeys.length === 0) return [];
  const finalGrid = gridKeys[gridKeys.length - 1];
  const finalCentre = gridKeyToLatLng(finalGrid);
  const graph = ensureRoadGraph();
  const startGrid = latLngToGridKey(startPos[0], startPos[1]);
  const allGrids = [startGrid, ...gridKeys].filter((g, i, arr) => i === 0 || g !== arr[i - 1]);

  if (graph) {
    const startNode = nearestNodeInGrids(graph, startPos, [startGrid, gridKeys[0]]);
    if (startNode >= 0) {
      const allowed = new Set(allGrids);
      const route = routeWithinGrids(graph, startNode, finalGrid, allowed, false)
        ?? routeWithinGrids(graph, startNode, finalGrid, withNeighbourRing(allGrids), false)
        ?? routeWithinGrids(graph, startNode, finalGrid, allowed, true);
      if (route) {
        const points = route.map(id => graph.coords[id]);
        const first = points[0];
        if (first[0] !== startPos[0] || first[1] !== startPos[1]) points.unshift(startPos);
        if (graph.grids[route[route.length - 1]] !== finalGrid) points.push(finalCentre);
        return points.length >= 2 ? points : [startPos, finalCentre];
      }
    }
  }

  return [startPos, ...allGrids.slice(1).map(gridKeyToLatLng)];
}

export function latLngToGridKey(lat: number, lng: number): string {
  const [easting, northing] = proj4("EPSG:4326", BNG, [lng, lat]);
  const e = Math.floor(easting / 1000) * 1000;
  const n = Math.floor(northing / 1000) * 1000;
  return `${e}-${n}`;
}

export function snapToGridCenter(lat: number, lng: number): { lat: number; lng: number } {
  const [easting, northing] = proj4("EPSG:4326", BNG, [lng, lat]);
  const e = Math.floor(easting / 1000) * 1000 + 500;
  const n = Math.floor(northing / 1000) * 1000 + 500;
  const [snappedLng, snappedLat] = proj4(BNG, "EPSG:4326", [e, n]);
  return { lat: snappedLat, lng: snappedLng };
}

function calculateGridSquaresWithRoads(roads: RoadSegment[]): Set<string> {
  const gridSquares = new Set<string>();

  for (const road of roads) {
    for (const [lat, lng] of road.coordinates) {
      const gridKey = latLngToGridKey(lat, lng);
      gridSquares.add(gridKey);
    }

    for (let i = 0; i < road.coordinates.length - 1; i++) {
      const [lat1, lng1] = road.coordinates[i];
      const [lat2, lng2] = road.coordinates[i + 1];

      const steps = Math.ceil(
        Math.sqrt(Math.pow(lat2 - lat1, 2) + Math.pow(lng2 - lng1, 2)) * 1000
      );
      for (let j = 1; j < steps; j++) {
        const t = j / steps;
        const lat = lat1 + t * (lat2 - lat1);
        const lng = lng1 + t * (lng2 - lng1);
        const gridKey = latLngToGridKey(lat, lng);
        gridSquares.add(gridKey);
      }
    }
  }

  return gridSquares;
}

function linkCardinal(adj: Map<string, Set<string>>, gridA: string, gridB: string) {
  if (gridA === gridB) return;
  const [eA, nA] = gridA.split("-").map(Number);
  const [eB, nB] = gridB.split("-").map(Number);
  const de = Math.abs(eA - eB);
  const dn = Math.abs(nA - nB);
  if (de + dn !== 1000) return;
  if (!adj.has(gridA)) adj.set(gridA, new Set());
  if (!adj.has(gridB)) adj.set(gridB, new Set());
  adj.get(gridA)!.add(gridB);
  adj.get(gridB)!.add(gridA);
}

function addAdjacency(adj: Map<string, Set<string>>, gridA: string, gridB: string) {
  if (gridA === gridB) return;
  const [eA, nA] = gridA.split("-").map(Number);
  const [eB, nB] = gridB.split("-").map(Number);
  const de = Math.abs(eA - eB);
  const dn = Math.abs(nA - nB);
  if (de + dn === 1000) {
    linkCardinal(adj, gridA, gridB);
    return;
  }
  if (de === 1000 && dn === 1000) {
    const mid1 = `${eA}-${nB}`;
    const mid2 = `${eB}-${nA}`;
    linkCardinal(adj, gridA, mid1);
    linkCardinal(adj, mid1, gridB);
    linkCardinal(adj, gridA, mid2);
    linkCardinal(adj, mid2, gridB);
  }
}

function calculateGridAdjacency(roads: RoadSegment[]): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();

  for (const road of roads) {
    for (let i = 0; i < road.coordinates.length - 1; i++) {
      const [lat1, lng1] = road.coordinates[i];
      const [lat2, lng2] = road.coordinates[i + 1];
      const gridA = latLngToGridKey(lat1, lng1);
      const gridB = latLngToGridKey(lat2, lng2);

      addAdjacency(adj, gridA, gridB);

      const steps = Math.ceil(
        Math.sqrt(Math.pow(lat2 - lat1, 2) + Math.pow(lng2 - lng1, 2)) * 1000
      );
      let prevGrid = gridA;
      for (let j = 1; j < steps; j++) {
        const t = j / steps;
        const lat = lat1 + t * (lat2 - lat1);
        const lng = lng1 + t * (lng2 - lng1);
        const curGrid = latLngToGridKey(lat, lng);
        addAdjacency(adj, prevGrid, curGrid);
        prevGrid = curGrid;
      }
    }
  }

  return adj;
}

let activeRoadDataLoad: { controller: AbortController; promise: Promise<void> } | null = null;
const ROAD_DATA_MAX_AUTO_RETRIES = 5;
let roadDataRetryTimer: ReturnType<typeof setTimeout> | null = null;
let roadDataRetryCount = 0;

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

export function isRoadDataLoading(): boolean {
  return activeRoadDataLoad !== null;
}

export function cancelRoadDataLoad(): void {
  if (!activeRoadDataLoad) return;
  const { controller } = activeRoadDataLoad;
  activeRoadDataLoad = null;
  controller.abort(new Error("Road data load cancelled"));
  clearRoadDataRetry();
  roadDataStatusCallback?.("error");
}

export function loadRoadData(
  centerLat: number,
  centerLng: number,
  radiusKm: number = 5
): Promise<void> {
  if (activeRoadDataLoad) {
    return activeRoadDataLoad.promise;
  }
  clearRoadDataRetry();
  const controller = new AbortController();
  const promise = performRoadDataLoad(centerLat, centerLng, radiusKm, controller.signal).finally(() => {
    if (activeRoadDataLoad?.controller === controller) {
      activeRoadDataLoad = null;
    }
  });
  activeRoadDataLoad = { controller, promise };
  return promise;
}

function boundsAround(centerLat: number, centerLng: number, radiusKm: number): RoadDataCache["bounds"] {
  const latDelta = radiusKm / 111;
  const lngDelta = radiusKm / (111 * Math.cos((centerLat * Math.PI) / 180));
  return {
    south: centerLat - latDelta,
    west: centerLng - lngDelta,
    north: centerLat + latDelta,
    east: centerLng + lngDelta,
  };
}

function cacheCovers(bounds: RoadDataCache["bounds"]): boolean {
  return roadDataCache !== null &&
    boundsContain(roadDataCache.bounds, bounds) &&
    Date.now() - roadDataCache.timestamp < STORAGE_MAX_AGE;
}

function announceCachedRoadData(): void {
  neighborArrayCache.clear();
  roadGraph = null;
  roadDataStatusCallback?.("loaded");
  notifyRoadDataListeners();
}

function applyRoadData(bounds: RoadDataCache["bounds"], result: RoadQueryResult): void {
  const { roads, motorways, motorwayJunctions, railwayStations } = result;
  const gridSquaresWithRoads = calculateGridSquaresWithRoads(roads);
  const abRoads = roads.filter((r) => r.type === "A" || r.type === "B");
  const gridSquaresWithABRoads = calculateGridSquaresWithRoads(abRoads);
  const aRoads = roads.filter((r) => r.type === "A");
  const gridSquaresWithARoads = calculateGridSquaresWithRoads(aRoads);
  const bRoads = roads.filter((r) => r.type === "B");
  const gridSquaresWithBRoads = calculateGridSquaresWithRoads(bRoads);
  const gridAdjacency = calculateGridAdjacency(abRoads);

  roadGraph = null;
  neighborArrayCache.clear();
  roadDataCache = {
    bounds,
    roads,
    motorways,
    gridSquaresWithRoads,
    gridSquaresWithABRoads,
    gridSquaresWithARoads,
    gridSquaresWithBRoads,
    gridAdjacency,
    motorwayJunctions,
    railwayStations,
    timestamp: Date.now(),
  };

  saveToStorage(roadDataCache);
  notifyRoadDataListeners();

  log.info(
    `Loaded ${roads.length} road segments, ${motorways.length} motorway segments, ${motorwayJunctions.length} junctions, ${railwayStations.length} stations, ${gridSquaresWithRoads.size} grid squares with roads, ${gridSquaresWithABRoads.size} with A/B roads, ${gridAdjacency.size} connected grids`
  );
  roadDataStatusCallback?.("loaded");
}

async function performRoadDataLoad(
  centerLat: number,
  centerLng: number,
  radiusKm: number,
  signal: AbortSignal
): Promise<void> {
  if (!roadDataCache) {
    roadDataCache = loadFromStorage();
  }

  const fullBounds = boundsAround(centerLat, centerLng, radiusKm);
  if (cacheCovers(fullBounds)) {
    announceCachedRoadData();
    return;
  }

  const coreBounds = radiusKm > CORE_RADIUS_KM ? boundsAround(centerLat, centerLng, CORE_RADIUS_KM) : fullBounds;
  let coreReady = cacheCovers(coreBounds);

  try {
    if (coreReady) {
      announceCachedRoadData();
    } else {
      log.info("Loading road data for area:", coreBounds);
      roadDataStatusCallback?.("loading");
      const core = await queryRoads(coreBounds.south, coreBounds.west, coreBounds.north, coreBounds.east, signal);
      if (!cacheCovers(coreBounds)) {
        applyRoadData(coreBounds, core);
      } else {
        announceCachedRoadData();
      }
      coreReady = true;
    }

    if (coreBounds !== fullBounds) {
      log.info("Loading full road data area in the background:", fullBounds);
      const full = await queryRoads(fullBounds.south, fullBounds.west, fullBounds.north, fullBounds.east, signal, FULL_AREA_TIMEOUT_MS);
      if (!cacheCovers(fullBounds)) {
        applyRoadData(fullBounds, full);
      }
    }
    roadDataRetryCount = 0;
  } catch (error) {
    if (signal.aborted) {
      log.info("Road data load cancelled");
      return;
    }
    if (coreReady) {
      log.warn("Full road data area failed to load, playing on the nearby roads for now:", error);
      roadDataStatusCallback?.("loaded");
    } else {
      log.error("Failed to load road data:", error);
      roadDataStatusCallback?.("error");
    }
    scheduleRoadDataRetry(centerLat, centerLng, radiusKm);
  }
}

function scheduleRoadDataRetry(centerLat: number, centerLng: number, radiusKm: number): void {
  if (roadDataRetryTimer !== null || roadDataRetryCount >= ROAD_DATA_MAX_AUTO_RETRIES) return;
  const delayMs = Math.min(5000 * 2 ** roadDataRetryCount, 60000);
  roadDataRetryCount++;
  log.info(`Retrying road data load in ${delayMs / 1000}s (attempt ${roadDataRetryCount}/${ROAD_DATA_MAX_AUTO_RETRIES})`);
  roadDataRetryTimer = setTimeout(() => {
    roadDataRetryTimer = null;
    void loadRoadData(centerLat, centerLng, radiusKm);
  }, delayMs);
}

function clearRoadDataRetry(): void {
  if (roadDataRetryTimer !== null) {
    clearTimeout(roadDataRetryTimer);
    roadDataRetryTimer = null;
  }
}

export function gridHasRoad(gridKey: string): boolean {
  if (!roadDataCache) {
    return true;
  }
  return roadDataCache.gridSquaresWithRoads.has(gridKey);
}

export function gridHasABRoad(gridKey: string): boolean {
  if (!roadDataCache) {
    return true;
  }
  return roadDataCache.gridSquaresWithABRoads.has(gridKey);
}

function boundsContain(
  outer: { south: number; north: number; west: number; east: number },
  inner: { south: number; north: number; west: number; east: number },
): boolean {
  return (
    inner.south >= outer.south &&
    inner.north <= outer.north &&
    inner.west >= outer.west &&
    inner.east <= outer.east
  )
}

export function getAdjacentRoadGrids(gridKey: string): string[] {
  if (!roadDataCache) {
    return allAdjacentGrids(gridKey)
  }

  const cached = neighborArrayCache.get(gridKey)
  if (cached) return cached

  const linked = roadDataCache.gridAdjacency.get(gridKey)
  const result = linked ? Array.from(linked) : []
  neighborArrayCache.set(gridKey, result)
  return result
}

function allAdjacentGrids(gridKey: string): string[] {
  const [e, n] = gridKey.split("-").map(Number);
  return [
    `${e}-${n + 1000}`,
    `${e}-${n - 1000}`,
    `${e + 1000}-${n}`,
    `${e - 1000}-${n}`,
  ];
}

export function reachableRoadGrids(
  startGridKey: string,
  maxSteps: number,
  excludeKeys: Set<string> = new Set(),
  gameBounds: GameBounds | null = null
): Map<string, number> {
  const visited = new Map<string, number>();
  const hasCache = roadDataCache !== null;
  const startHasRoad = hasCache ? roadDataCache!.gridSquaresWithABRoads.has(startGridKey) : false;
  const abRoadCount = hasCache ? roadDataCache!.gridSquaresWithABRoads.size : 0;
  const adjCount = hasCache ? roadDataCache!.gridAdjacency.size : 0;
  const startNeighbors = getAdjacentRoadGrids(startGridKey);
  log.debug(`reachableRoadGrids: start=${startGridKey} maxSteps=${maxSteps} excludeKeys=${excludeKeys.size} roadDataLoaded=${hasCache} abRoads=${abRoadCount} adjEntries=${adjCount} startHasRoad=${startHasRoad} startNeighbors=${startNeighbors.length} [${startNeighbors.slice(0, 4).join(", ")}]`);

  const queue: Array<{ key: string; depth: number }> = [{ key: startGridKey, depth: 0 }];
  visited.set(startGridKey, 0);
  let head = 0

  while (head < queue.length) {
    const current = queue[head++]
    if (current.depth >= maxSteps) continue;

    const neighbors = getAdjacentRoadGrids(current.key);

    for (const neighbor of neighbors) {
      if (visited.has(neighbor) || excludeKeys.has(neighbor)) continue;
      if (isGridOutsideBounds(neighbor, gameBounds)) continue;
      visited.set(neighbor, current.depth + 1);
      queue.push({ key: neighbor, depth: current.depth + 1 });
    }
  }

  visited.delete(startGridKey);
  log.debug(`reachableRoadGrids: found ${visited.size} reachable grids from ${startGridKey} in ${maxSteps} steps`);
  return visited;
}

export function shortestPath(
  startGridKey: string,
  targetGridKey: string,
  maxSteps: number,
  excludeKeys: Set<string> = new Set(),
  gameBounds: GameBounds | null = null
): string[] | null {
  const cameFrom = new Map<string, string>();
  const queue: Array<{ key: string; depth: number }> = [{ key: startGridKey, depth: 0 }];
  const visited = new Set<string>([startGridKey]);
  let head = 0

  while (head < queue.length) {
    const current = queue[head++]
    if (current.key === targetGridKey && current.depth > 0) {
      const path: string[] = [];
      let step = targetGridKey;
      while (step !== startGridKey) {
        path.unshift(step);
        const prev = cameFrom.get(step);
        if (!prev) break;
        step = prev;
      }
      return path;
    }
    if (current.depth >= maxSteps) continue;

    const neighbors = getAdjacentRoadGrids(current.key);

    for (const neighbor of neighbors) {
      if (visited.has(neighbor) || excludeKeys.has(neighbor)) continue;
      if (isGridOutsideBounds(neighbor, gameBounds)) continue;
      visited.add(neighbor);
      cameFrom.set(neighbor, current.key);
      queue.push({ key: neighbor, depth: current.depth + 1 });
    }
  }

  return null;
}

export function pathsAtExactSteps(
  startGridKey: string,
  exactSteps: number,
  excludeKeys: Set<string> = new Set(),
  gameBounds: GameBounds | null = null
): string[][] {
  const cameFrom = new Map<string, string>()
  const depth = new Map<string, number>([[startGridKey, 0]])
  const queue = [startGridKey]
  let head = 0

  while (head < queue.length) {
    const current = queue[head++]
    const currentDepth = depth.get(current)!
    if (currentDepth >= exactSteps) continue

    const neighbors = getAdjacentRoadGrids(current)
    for (const neighbor of neighbors) {
      if (depth.has(neighbor) || excludeKeys.has(neighbor)) continue
      if (isGridOutsideBounds(neighbor, gameBounds)) continue
      depth.set(neighbor, currentDepth + 1)
      cameFrom.set(neighbor, current)
      queue.push(neighbor)
    }
  }

  const paths: string[][] = []
  for (const [key, steps] of depth) {
    if (steps !== exactSteps) continue
    const path: string[] = []
    let step = key
    while (step !== startGridKey) {
      path.unshift(step)
      const prev = cameFrom.get(step)
      if (!prev) break
      step = prev
    }
    if (path.length === exactSteps) paths.push(path)
  }
  return paths
}

export function exactStepEndpoints(
  startGridKey: string,
  exactSteps: number,
  excludeKeys: Set<string> = new Set()
): Set<string> {
  const endpoints = new Set<string>();
  const hasRoads = isRoadDataLoaded();
  const visited = new Set<string>([startGridKey]);

  function dfs(key: string, depth: number) {
    if (depth === exactSteps) {
      endpoints.add(key);
      return;
    }

    const neighbors = hasRoads
      ? getAdjacentRoadGrids(key)
      : allAdjacentGrids(key);

    for (const neighbor of neighbors) {
      if (visited.has(neighbor) || excludeKeys.has(neighbor)) continue;
      visited.add(neighbor);
      dfs(neighbor, depth + 1);
      visited.delete(neighbor);
    }
  }

  dfs(startGridKey, 0);
  return endpoints;
}

export function findExactPath(
  startGridKey: string,
  targetGridKey: string,
  exactSteps: number,
  excludeKeys: Set<string> = new Set()
): string[] | null {
  const hasRoads = isRoadDataLoaded();
  const visited = new Set<string>([startGridKey]);
  const path: string[] = [];

  function dfs(key: string, depth: number): boolean {
    if (depth === exactSteps) {
      return key === targetGridKey;
    }

    const neighbors = hasRoads
      ? getAdjacentRoadGrids(key)
      : allAdjacentGrids(key);

    for (const neighbor of neighbors) {
      if (visited.has(neighbor) || excludeKeys.has(neighbor)) continue;
      visited.add(neighbor);
      path.push(neighbor);
      if (dfs(neighbor, depth + 1)) return true;
      path.pop();
      visited.delete(neighbor);
    }
    return false;
  }

  if (dfs(startGridKey, 0)) {
    return [...path];
  }
  return null;
}

export function allPathsToEndpoints(
  startGridKey: string,
  exactSteps: number,
  excludeKeys: Set<string> = new Set(),
  maxPaths = 200
): string[][] {
  const paths: string[][] = [];
  const hasRoads = isRoadDataLoaded();
  const visited = new Set<string>([startGridKey]);
  const currentPath: string[] = [];

  function dfs(key: string, depth: number): boolean {
    if (paths.length >= maxPaths) return true;
    if (depth === exactSteps) {
      paths.push([...currentPath]);
      return false;
    }

    const neighbors = hasRoads
      ? getAdjacentRoadGrids(key)
      : allAdjacentGrids(key);

    for (const neighbor of neighbors) {
      if (visited.has(neighbor) || excludeKeys.has(neighbor)) continue;
      visited.add(neighbor);
      currentPath.push(neighbor);
      if (dfs(neighbor, depth + 1)) return true;
      currentPath.pop();
      visited.delete(neighbor);
    }
    return false;
  }

  dfs(startGridKey, 0);
  return paths;
}

export function isRoadDataLoaded(): boolean {
  return roadDataCache !== null;
}

export function roadDataCoversPosition(lat: number, lng: number): boolean {
  if (!roadDataCache) return false;
  const { bounds } = roadDataCache;
  return lat >= bounds.south && lat <= bounds.north && lng >= bounds.west && lng <= bounds.east;
}


const MOTORWAY_PROXIMITY_METRES = 150;

function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function distToSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return haversineMetres(px, py, ax, ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return haversineMetres(px, py, ax + t * dx, ay + t * dy);
}

export function gridHasARoad(gridKey: string): boolean {
  if (!roadDataCache) return true;
  return roadDataCache.gridSquaresWithARoads.has(gridKey);
}

export function gridHasBRoad(gridKey: string): boolean {
  if (!roadDataCache) return true;
  return roadDataCache.gridSquaresWithBRoads.has(gridKey);
}

export function motorwayJunctions(): MotorwayJunction[] {
  return roadDataCache?.motorwayJunctions ?? [];
}

export function railwayStations(): RailwayStation[] {
  return roadDataCache?.railwayStations ?? [];
}

export function isNearMotorway(lat: number, lng: number): boolean {
  if (!roadDataCache || roadDataCache.motorways.length === 0) return false;
  for (const mw of roadDataCache.motorways) {
    for (let i = 0; i < mw.coordinates.length - 1; i++) {
      const [aLat, aLng] = mw.coordinates[i];
      const [bLat, bLng] = mw.coordinates[i + 1];
      if (distToSegment(lat, lng, aLat, aLng, bLat, bLng) <= MOTORWAY_PROXIMITY_METRES) {
        return true;
      }
    }
  }
  return false;
}

