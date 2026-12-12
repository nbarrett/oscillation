import { log } from "@/lib/utils";
import { classifyChurch, type PoiCategory } from "@/lib/poi-categories";
import { readFile } from "node:fs/promises"
import { gunzipSync } from "node:zlib"
import { type GameBounds } from "@/lib/area-size"
import { db } from "@/server/db";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
];

const FETCH_TIMEOUT_MS = 30000;
const HEDGE_DELAY_MS = 2500;


const POI_DB_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

export interface OverpassResponse {
  elements: OverpassElement[];
}

async function readBodyExcerpt(response: Response): Promise<string> {
  try {
    const body = await response.text();
    return body.slice(0, 300).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

function describeFetchError(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as Error & { cause?: { code?: string; message?: string; address?: string; port?: number; errno?: number } }).cause;
  if (!cause) return e.message;
  const parts: string[] = [e.message];
  if (cause.code) parts.push(`code=${cause.code}`);
  if (cause.address) parts.push(`address=${cause.address}${cause.port ? `:${cause.port}` : ""}`);
  if (cause.message && cause.message !== e.message) parts.push(cause.message);
  return parts.join(" ");
}

async function queryOneEndpoint(
  endpoint: string,
  query: string,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<OverpassResponse> {
  const startTime = Date.now();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "oscillation-game/1.0 (https://github.com/nbarrett/oscillation)",
      "Accept": "application/json",
    },
    body: `data=${encodeURIComponent(query)}`,
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  });

  const elapsed = Date.now() - startTime;

  if (!response.ok) {
    const bodyExcerpt = await readBodyExcerpt(response);
    const server = response.headers.get("server");
    const retryAfter = response.headers.get("retry-after");
    const msg = `HTTP ${response.status} ${response.statusText}${server ? ` (server=${server})` : ""}${retryAfter ? ` retry-after=${retryAfter}` : ""}${bodyExcerpt ? ` — ${bodyExcerpt}` : ""}`;
    log.warn(`Overpass: ${endpoint} failed after ${elapsed}ms — ${msg}`);
    throw new Error(msg);
  }

  const text = await response.text();
  if (text.trimStart().startsWith("<")) {
    const xmlExcerpt = text.slice(0, 300).replace(/\s+/g, " ").trim();
    log.warn(`Overpass: ${endpoint} returned XML after ${elapsed}ms — ${xmlExcerpt}`);
    throw new Error(`XML response: ${xmlExcerpt}`);
  }

  const parsed = JSON.parse(text) as OverpassResponse;
  log.debug(`Overpass: ${endpoint} success after ${elapsed}ms — ${parsed.elements.length} elements`);
  return parsed;
}

export async function queryOverpass(query: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<OverpassResponse> {
  const queryPreview = query.slice(0, 120).replace(/\s+/g, " ");
  log.debug(`Overpass: hedged race across ${OVERPASS_ENDPOINTS.length} endpoints (timeout=${timeoutMs}ms, hedgeDelay=${HEDGE_DELAY_MS}ms, query=${queryPreview}...)`);

  const sharedController = new AbortController();
  const startedAt = Date.now();

  const attempts = OVERPASS_ENDPOINTS.map(async (endpoint, idx) => {
    if (idx > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, idx * HEDGE_DELAY_MS);
        sharedController.signal.addEventListener("abort", () => {
          clearTimeout(timer);
          resolve();
        }, { once: true });
      });
      if (sharedController.signal.aborted) throw new Error("aborted (winner already found)");
      log.debug(`Overpass: hedge fire +${idx * HEDGE_DELAY_MS}ms → ${endpoint}`);
    } else {
      log.debug(`Overpass: hedge fire +0ms → ${endpoint}`);
    }
    return queryOneEndpoint(endpoint, query, timeoutMs, sharedController.signal);
  });

  try {
    const result = await Promise.any(attempts);
    const totalElapsed = Date.now() - startedAt;
    log.debug(`Overpass: race won in ${totalElapsed}ms — cancelling remaining attempts`);
    sharedController.abort();
    return result;
  } catch (err) {
    sharedController.abort();
    const errors = err instanceof AggregateError
      ? err.errors.map((e, i) => `${OVERPASS_ENDPOINTS[i]}: ${describeFetchError(e)}`)
      : [describeFetchError(err)];
    const summary = errors.join(" | ");
    log.error(`Overpass: all ${OVERPASS_ENDPOINTS.length} endpoints failed — ${summary}`);
    throw new Error(summary);
  }
}

function classifyElement(tags: Record<string, string>, elementId: number): PoiCategory | null {
  if (tags["amenity"] === "pub") return "pub";
  if (tags["amenity"] === "place_of_worship" && tags["religion"] === "christian") {
    return classifyChurch(tags, elementId);
  }
  if (tags["building"] === "cathedral") return classifyChurch(tags, elementId);
  if (tags["amenity"] === "telephone" || tags["emergency"] === "phone") return "phone";
  if (tags["amenity"] === "school" || tags["amenity"] === "college") return "school";
  return null;
}

export interface PoiCandidate {
  category: PoiCategory;
  osmId: number;
  name: string | null;
  lat: number;
  lng: number;
}

interface ClassifyResult {
  counts: Record<PoiCategory, number>;
  candidates: PoiCandidate[];
  hasMotorway: boolean;
  hasRailway: boolean;
}

function classifyElements(data: OverpassResponse): ClassifyResult {
  const counts: Record<PoiCategory, number> = { pub: 0, spire: 0, tower: 0, phone: 0, school: 0 };
  const candidates: PoiCandidate[] = [];

  for (const el of data.elements) {
    const category = classifyElement(el.tags ?? {}, el.id);
    if (!category) continue;
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null) continue;
    counts[category]++;
    candidates.push({
      category,
      osmId: el.id,
      name: el.tags?.["name"] ?? null,
      lat,
      lng,
    });
  }

  return { counts, candidates, hasMotorway: false, hasRailway: false };
}

async function areaElements({ south, west, north, east }: GameBounds): Promise<OverpassElement[]> {
  const extract = [
    { name: "cambridge", south: 52.015, north: 52.345, west: -0.21, east: 0.41 },
    { name: "oxford", south: 51.62, north: 51.89, west: -1.48, east: -1.04 },
    { name: "canterbury", south: 51.14, north: 51.42, west: 0.84, east: 1.31 },
  ].find(b => south >= b.south && north <= b.north && west >= b.west && east <= b.east)
  if (extract) {
    const archive = await readFile(process.cwd() + "/db/" + extract.name + ".osm.json.gz")
    return JSON.parse(gunzipSync(archive).toString())
  }
  const bbox = [south, west, north, east].map(n => n.toFixed(5)).join(",")
  const cacheKey = "board-v2:" + bbox
  const cached = await db.poiValidationCache.findUnique({ where: { cacheKey } })
  if (cached && Date.now() - cached.validatedAt.getTime() < POI_DB_CACHE_TTL_MS) {
    return cached.result as unknown as OverpassElement[]
  }
  const query = [
    "[out:json][timeout:38];(",
    `nwr["amenity"~"^(pub|place_of_worship|telephone|school|college)$"](${bbox});`,
    `node["emergency"="phone"](${bbox});way["building"="cathedral"](${bbox});`,
    ");out tags center;(",
    `way["railway"="rail"](${bbox});way["waterway"~"^(river|canal)$"](${bbox});`,
    `way["route"="ferry"]["motor_vehicle"!="no"](${bbox});way["power"="line"](${bbox});`,
    `way["highway"]["ref"~"^[AB]"]["bridge"="yes"](${bbox});`,
    `way["boundary"="administrative"]["admin_level"~"^(6|8)$"](${bbox});`,
    ");out tags geom;",
  ].join("")
  try {
    const { elements } = await queryOverpass(query, 45000)
    const result = JSON.parse(JSON.stringify(elements))
    await db.poiValidationCache.upsert({
      where: { cacheKey }, create: { cacheKey, result }, update: { result, validatedAt: new Date() },
    }).catch(error => log.warn("Unable to cache map features", error))
    return elements
  } catch (error) {
    if (cached) return cached.result as unknown as OverpassElement[]
    throw error
  }
}

export async function boardFeatures(bounds: GameBounds) {
  const elements = await areaElements(bounds)
  const { candidates } = classifyElements({ elements })
  return { candidates, ways: elements.filter(el => el.geometry && el.geometry.length > 1) }
}
