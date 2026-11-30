import { gunzipSync, gzipSync } from "node:zlib";
import { db } from "@/server/db";
import { log } from "@/lib/utils";

const WFS_URL = "https://api.os.uk/features/v1/wfs";
const PAGE_SIZE = 100;
const MAX_PAGES_PER_TILE = 60;
const MAX_CONCURRENT_REQUESTS = 6;
const REQUEST_INTERVAL_MS = 110;
const REQUEST_TIMEOUT_MS = 15000;
const REQUEST_RETRIES = 5;
const RATE_LIMIT_RETRIES = 40;
const RATE_LIMIT_PAUSE_MS = 5000;
const RATE_LIMIT_MAX_PAUSE_MS = 30000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DB_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_MEMORY_TILES = 400;
const MAX_MEMORY_AREAS = 12;
const DB_CACHE_RETRY_MS = 10 * 60 * 1000;
const DB_CACHE_VERSION = "v1";
const JUNCTION_LINK_METRES = 60;
const JUNCTION_MERGE_METRES = 600;
const JUNCTION_CELL_DEGREES = 0.002;

export interface Bounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface OsRoadSegment {
  id: number;
  type: "A" | "B" | "M";
  highway: string;
  ref?: string;
  coordinates: [number, number][];
}

export interface OsRoadData {
  roads: OsRoadSegment[];
  motorways: OsRoadSegment[];
  motorwayJunctions: { id: number; lat: number; lng: number; ref?: string }[];
  railwayStations: { id: number; lat: number; lng: number; name?: string }[];
}

interface WfsFeature {
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown>;
}

interface Layer {
  typeName: string;
  types: string[] | null;
  idOffset: number;
  tileLat: number;
  tileLng: number;
}

const ROAD_LAYERS: Layer[] = [
  { typeName: "Zoomstack_RoadsNational", types: null, idOffset: 1_000_000_000, tileLat: 0.25, tileLng: 0.4 },
  { typeName: "Zoomstack_RoadsRegional", types: null, idOffset: 2_000_000_000, tileLat: 0.2, tileLng: 0.32 },
  { typeName: "Zoomstack_RoadsLocal", types: ["Minor"], idOffset: 3_000_000_000, tileLat: 0.05, tileLng: 0.08 },
];

const STATION_LAYER: Layer = { typeName: "Zoomstack_RailwayStations", types: null, idOffset: 4_000_000_000, tileLat: 0.5, tileLng: 0.8 };

const tileCache = new Map<string, { features: WfsFeature[]; timestamp: number }>();
const tileInFlight = new Map<string, Promise<WfsFeature[]>>();
const areaCache = new Map<string, { data: OsRoadData; timestamp: number }>();
const areaInFlight = new Map<string, Promise<OsRoadData>>();

let activeRequests = 0;
const requestQueue: (() => void)[] = [];
let nextRequestAt = 0;
let pausedUntil = 0;
let consecutiveRateLimits = 0;
let requestsSent = 0;
let dbCacheDisabledUntil = 0;

function remember<T>(cache: Map<string, T>, key: string, value: T, limit: number): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest == null) break;
    cache.delete(oldest);
  }
}

export function osRoadsAvailable(): boolean {
  return Boolean(process.env.OS_MAPS_API_KEY);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRateLimit(): Promise<void> {
  for (;;) {
    const now = Date.now();
    const readyAt = Math.max(nextRequestAt, pausedUntil);
    if (readyAt <= now) {
      nextRequestAt = now + REQUEST_INTERVAL_MS;
      return;
    }
    await sleep(readyAt - now);
  }
}

async function withRequestSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeRequests >= MAX_CONCURRENT_REQUESTS) {
    await new Promise<void>((resolve) => requestQueue.push(resolve));
  }
  activeRequests++;
  try {
    await waitForRateLimit();
    requestsSent++;
    return await task();
  } finally {
    activeRequests--;
    requestQueue.shift()?.();
  }
}

function pauseForRateLimit(retryAfter: string | null): number {
  const retryAfterSeconds = retryAfter === null ? NaN : Number(retryAfter);
  consecutiveRateLimits++;
  const pauseMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
    ? Math.min(retryAfterSeconds * 1000, RATE_LIMIT_MAX_PAUSE_MS)
    : Math.min(RATE_LIMIT_PAUSE_MS * consecutiveRateLimits, RATE_LIMIT_MAX_PAUSE_MS);
  pausedUntil = Math.max(pausedUntil, Date.now() + pauseMs);
  return pauseMs;
}

function filterXml(bounds: Bounds, types: string[] | null): string {
  const bbox = [
    "<ogc:BBOX><ogc:PropertyName>SHAPE</ogc:PropertyName>",
    `<gml:Envelope xmlns:gml="http://www.opengis.net/gml" srsName="urn:ogc:def:crs:EPSG::4326">`,
    `<gml:lowerCorner>${bounds.south} ${bounds.west}</gml:lowerCorner>`,
    `<gml:upperCorner>${bounds.north} ${bounds.east}</gml:upperCorner>`,
    "</gml:Envelope></ogc:BBOX>",
  ].join("");
  const typeClauses = (types ?? []).map(
    (type) => `<ogc:PropertyIsEqualTo><ogc:PropertyName>Type</ogc:PropertyName><ogc:Literal>${type}</ogc:Literal></ogc:PropertyIsEqualTo>`,
  );
  const typeFilter = typeClauses.length === 0
    ? ""
    : typeClauses.length === 1
      ? typeClauses[0]
      : `<ogc:Or>${typeClauses.join("")}</ogc:Or>`;
  const body = typeFilter ? `<ogc:And>${bbox}${typeFilter}</ogc:And>` : bbox;
  return `<ogc:Filter xmlns:ogc="http://www.opengis.net/ogc">${body}</ogc:Filter>`;
}

function trimFeature(feature: WfsFeature): WfsFeature {
  const { Type, Number: number, Name, OBJECTID } = feature.properties;
  return { geometry: feature.geometry, properties: { Type, Number: number, Name, OBJECTID } };
}

class NonRetryableError extends Error {}

function retryDelayMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 16000) + Math.floor(Math.random() * 500);
}

async function fetchPage(layer: Layer, filter: string, startIndex: number, key: string): Promise<WfsFeature[]> {
  const params = new URLSearchParams({
    service: "wfs",
    version: "2.0.0",
    request: "GetFeature",
    typeNames: `osfeatures:${layer.typeName}`,
    outputFormat: "GEOJSON",
    srsName: "EPSG:4326",
    count: String(PAGE_SIZE),
    startIndex: String(startIndex),
    filter,
    key,
  });
  let failures = 0;
  let rateLimits = 0;
  for (;;) {
    try {
      const response = await withRequestSlot(() =>
        fetch(`${WFS_URL}?${params.toString()}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
      );
      if (response.ok) {
        const data = await response.json() as { features?: WfsFeature[] };
        consecutiveRateLimits = 0;
        return (data.features ?? []).map(trimFeature);
      }
      if (response.status === 429) {
        rateLimits++;
        if (rateLimits > RATE_LIMIT_RETRIES) {
          throw new NonRetryableError(`OS Features API ${layer.typeName} still rate limited after ${RATE_LIMIT_RETRIES} retries`);
        }
        const pauseMs = pauseForRateLimit(response.headers.get("retry-after"));
        log.warn(`OS Features API ${layer.typeName} rate limited, pausing all requests for ${pauseMs}ms`);
        continue;
      }
      if (response.status < 500 || failures >= REQUEST_RETRIES) {
        throw new NonRetryableError(`OS Features API ${layer.typeName} returned ${response.status}`);
      }
      log.warn(`OS Features API ${layer.typeName} returned ${response.status}, retrying (attempt ${failures + 1}/${REQUEST_RETRIES})`);
    } catch (error) {
      if (error instanceof NonRetryableError || failures >= REQUEST_RETRIES) throw error;
    }
    await sleep(retryDelayMs(failures));
    failures++;
  }
}

async function fetchTile(layer: Layer, tile: Bounds, key: string): Promise<WfsFeature[]> {
  const filter = filterXml(tile, layer.types);
  const features: WfsFeature[] = [];
  for (let page = 0; page < MAX_PAGES_PER_TILE; page++) {
    const batch = await fetchPage(layer, filter, page * PAGE_SIZE, key);
    features.push(...batch);
    if (batch.length < PAGE_SIZE) return features;
  }
  log.warn(`OS Features API ${layer.typeName}: tile ${JSON.stringify(tile)} stopped after ${MAX_PAGES_PER_TILE} pages`);
  return features;
}

function tilesFor(layer: Layer, bounds: Bounds): Bounds[] {
  const tiles: Bounds[] = [];
  const firstRow = Math.floor(bounds.south / layer.tileLat);
  const lastRow = Math.floor(bounds.north / layer.tileLat);
  const firstCol = Math.floor(bounds.west / layer.tileLng);
  const lastCol = Math.floor(bounds.east / layer.tileLng);
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = firstCol; col <= lastCol; col++) {
      tiles.push({
        south: Number((row * layer.tileLat).toFixed(5)),
        north: Number(((row + 1) * layer.tileLat).toFixed(5)),
        west: Number((col * layer.tileLng).toFixed(5)),
        east: Number(((col + 1) * layer.tileLng).toFixed(5)),
      });
    }
  }
  return tiles;
}

function tileKeyFor(layer: Layer, tile: Bounds): string {
  return `${DB_CACHE_VERSION}:${layer.typeName}:${layer.tileLat}x${layer.tileLng}:${tile.south},${tile.west}`;
}

function dbCacheAvailable(): boolean {
  return Date.now() >= dbCacheDisabledUntil;
}

function disableDbCache(action: string, error: unknown): void {
  if (dbCacheAvailable()) {
    log.warn(`OS tile cache ${action} failed, using memory only for ${DB_CACHE_RETRY_MS / 60000} minutes:`, error instanceof Error ? error.message : String(error));
  }
  dbCacheDisabledUntil = Date.now() + DB_CACHE_RETRY_MS;
}

async function storedTiles(keys: string[]): Promise<Map<string, WfsFeature[]>> {
  const stored = new Map<string, WfsFeature[]>();
  if (keys.length === 0 || !dbCacheAvailable()) return stored;
  try {
    const rows = await db.osTileCache.findMany({
      where: { cacheKey: { in: keys }, fetchedAt: { gt: new Date(Date.now() - DB_CACHE_TTL_MS) } },
      select: { cacheKey: true, features: true },
    });
    for (const row of rows) {
      stored.set(row.cacheKey, JSON.parse(gunzipSync(row.features).toString("utf8")) as WfsFeature[]);
    }
  } catch (error) {
    disableDbCache("read", error);
  }
  return stored;
}

function storeTile(cacheKey: string, features: WfsFeature[]): void {
  if (!dbCacheAvailable()) return;
  const compressed = new Uint8Array(gzipSync(JSON.stringify(features)));
  db.osTileCache.upsert({
    where: { cacheKey },
    create: { cacheKey, features: compressed },
    update: { features: compressed, fetchedAt: new Date() },
  }).catch((error: unknown) => disableDbCache("write", error));
}

function cachedTile(layer: Layer, tile: Bounds, key: string): Promise<WfsFeature[]> {
  const tileKey = tileKeyFor(layer, tile);
  const cached = tileCache.get(tileKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) return Promise.resolve(cached.features);
  const pending = tileInFlight.get(tileKey);
  if (pending) return pending;
  const promise = fetchTile(layer, tile, key)
    .then((features) => {
      remember(tileCache, tileKey, { features, timestamp: Date.now() }, MAX_MEMORY_TILES);
      storeTile(tileKey, features);
      return features;
    })
    .finally(() => tileInFlight.delete(tileKey));
  tileInFlight.set(tileKey, promise);
  return promise;
}

function memoryTile(tileKey: string): WfsFeature[] | null {
  const cached = tileCache.get(tileKey);
  return cached && Date.now() - cached.timestamp < CACHE_TTL_MS ? cached.features : null;
}

async function layerFeatures(layer: Layer, bounds: Bounds, key: string): Promise<WfsFeature[]> {
  const tiles = tilesFor(layer, bounds);
  const missing = tiles
    .map((tile) => tileKeyFor(layer, tile))
    .filter((tileKey) => !memoryTile(tileKey) && !tileInFlight.has(tileKey));
  const stored = await storedTiles(missing);
  for (const [tileKey, features] of stored) {
    remember(tileCache, tileKey, { features, timestamp: Date.now() }, MAX_MEMORY_TILES);
  }
  const tileFeatures = await Promise.all(tiles.map((tile) => cachedTile(layer, tile, key)));
  const seen = new Set<unknown>();
  const features: WfsFeature[] = [];
  for (const feature of tileFeatures.flat()) {
    const id = feature.properties.OBJECTID;
    if (id != null && seen.has(id)) continue;
    seen.add(id);
    features.push(feature);
  }
  return features;
}

function lines(geometry: WfsFeature["geometry"]): [number, number][][] {
  if (!geometry) return [];
  if (geometry.type === "LineString") return [geometry.coordinates as [number, number][]];
  if (geometry.type === "MultiLineString") return geometry.coordinates as [number, number][][];
  return [];
}

function roadNumber(properties: Record<string, unknown>): string | null {
  const value = properties.Number;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== "null" ? trimmed.toUpperCase() : null;
}

function classify(layerType: string, number: string | null): { type: "A" | "B" | "M"; highway: string } | null {
  if (layerType === "Motorway" || number?.startsWith("M")) return { type: "M", highway: "motorway" };
  if (layerType === "A Road" || layerType === "Primary" || number?.startsWith("A")) return { type: "A", highway: "primary" };
  if (layerType === "B Road" || number?.startsWith("B")) return { type: "B", highway: "secondary" };
  if (layerType === "Minor") return { type: "B", highway: "unclassified" };
  return null;
}

function touchesBounds(coordinates: [number, number][], bounds: Bounds): boolean {
  return coordinates.some(([lat, lng]) => lat >= bounds.south && lat <= bounds.north && lng >= bounds.west && lng <= bounds.east);
}

function toSegments(features: WfsFeature[], layer: Layer, bounds: Bounds): OsRoadSegment[] {
  const segments: OsRoadSegment[] = [];
  features.forEach((feature, featureIndex) => {
    const number = roadNumber(feature.properties);
    const classification = classify(String(feature.properties.Type ?? ""), number);
    if (!classification) return;
    const objectId = Number(feature.properties.OBJECTID ?? featureIndex);
    lines(feature.geometry).forEach((coordinates, lineIndex) => {
      if (coordinates.length < 2 || !touchesBounds(coordinates, bounds)) return;
      segments.push({
        id: layer.idOffset + objectId * 10 + lineIndex,
        type: classification.type,
        highway: classification.highway,
        ...(number ? { ref: number } : {}),
        coordinates: coordinates.map(([lat, lng]) => [lat, lng]),
      });
    });
  });
  return segments;
}

function metresBetween(a: [number, number], b: [number, number]): number {
  const latMetres = (a[0] - b[0]) * 111320;
  const lngMetres = (a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(latMetres, lngMetres);
}

function cellKey(lat: number, lng: number): string {
  return `${Math.floor(lat / JUNCTION_CELL_DEGREES)}:${Math.floor(lng / JUNCTION_CELL_DEGREES)}`;
}

function deriveJunctions(motorways: OsRoadSegment[], roads: OsRoadSegment[]): OsRoadData["motorwayJunctions"] {
  if (motorways.length === 0) return [];
  const motorwayCells = new Map<string, [number, number][]>();
  for (const point of motorways.flatMap((segment) => segment.coordinates)) {
    const cell = cellKey(point[0], point[1]);
    const bucket = motorwayCells.get(cell);
    if (bucket) bucket.push(point);
    else motorwayCells.set(cell, [point]);
  }
  const nearMotorway = (point: [number, number]): boolean => {
    const row = Math.floor(point[0] / JUNCTION_CELL_DEGREES);
    const col = Math.floor(point[1] / JUNCTION_CELL_DEGREES);
    for (let dRow = -1; dRow <= 1; dRow++) {
      for (let dCol = -1; dCol <= 1; dCol++) {
        const bucket = motorwayCells.get(`${row + dRow}:${col + dCol}`);
        if (bucket?.some((candidate) => metresBetween(candidate, point) <= JUNCTION_LINK_METRES)) return true;
      }
    }
    return false;
  };

  const junctions: OsRoadData["motorwayJunctions"] = [];
  for (const road of roads) {
    if (road.highway === "unclassified") continue;
    const ends = [road.coordinates[0], road.coordinates[road.coordinates.length - 1]];
    for (const end of ends) {
      if (!nearMotorway(end)) continue;
      if (junctions.some((junction) => metresBetween([junction.lat, junction.lng], end) <= JUNCTION_MERGE_METRES)) continue;
      junctions.push({ id: 9_000_000_000 + junctions.length, lat: end[0], lng: end[1] });
    }
  }
  return junctions;
}

async function fetchFromOs(bounds: Bounds, key: string): Promise<OsRoadData> {
  const started = Date.now();
  const requestsBefore = requestsSent;
  const [roadLayers, stations] = await Promise.all([
    Promise.all(ROAD_LAYERS.map(async (layer) => toSegments(await layerFeatures(layer, bounds, key), layer, bounds))),
    layerFeatures(STATION_LAYER, bounds, key),
  ]);

  const allSegments = roadLayers.flat();
  const motorways = allSegments.filter((segment) => segment.type === "M");
  const roads = allSegments.filter((segment) => segment.type !== "M");
  const railwayStations = stations.flatMap((feature, index) => {
    const geometry = feature.geometry;
    if (!geometry || geometry.type !== "Point") return [];
    const [lat, lng] = geometry.coordinates as [number, number];
    if (lat < bounds.south || lat > bounds.north || lng < bounds.west || lng > bounds.east) return [];
    const name = typeof feature.properties.Name === "string" ? { name: feature.properties.Name } : {};
    return [{ id: STATION_LAYER.idOffset + Number(feature.properties.OBJECTID ?? index), lat, lng, ...name }];
  });
  const motorwayJunctions = deriveJunctions(motorways, roads);

  log.info(`OS roads: ${roads.length} roads, ${motorways.length} motorways, ${motorwayJunctions.length} junctions, ${railwayStations.length} stations in ${Date.now() - started}ms, ${requestsSent - requestsBefore} OS requests`);
  return { roads, motorways, motorwayJunctions, railwayStations };
}

function areaKey(bounds: Bounds): string {
  return [bounds.south, bounds.west, bounds.north, bounds.east].map((value) => value.toFixed(3)).join(",");
}

export async function osRoadData(bounds: Bounds): Promise<OsRoadData> {
  const key = process.env.OS_MAPS_API_KEY;
  if (!key) throw new Error("OS_MAPS_API_KEY is not set");

  const keyForArea = areaKey(bounds);
  const cached = areaCache.get(keyForArea);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) return cached.data;

  const pending = areaInFlight.get(keyForArea);
  if (pending) return pending;

  const promise = fetchFromOs(bounds, key)
    .then((data) => {
      remember(areaCache, keyForArea, { data, timestamp: Date.now() }, MAX_MEMORY_AREAS);
      return data;
    })
    .finally(() => areaInFlight.delete(keyForArea));
  areaInFlight.set(keyForArea, promise);
  return promise;
}
