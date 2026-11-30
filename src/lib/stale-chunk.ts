const RELOAD_KEY = "oscillation:stale-chunk-reload"
const RELOAD_COOLDOWN_MS = 30_000

const STALE_CHUNK_PATTERNS = [
  /ChunkLoadError/i,
  /Loading chunk [\w-]+ failed/i,
  /Loading CSS chunk/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /_next\/static\/chunks/i,
]

export function isStaleChunkError(error: unknown): boolean {
  if (!error) return false
  const text = error instanceof Error
    ? `${error.name} ${error.message}`
    : typeof error === "string"
      ? error
      : String((error as { message?: unknown }).message ?? "")
  return STALE_CHUNK_PATTERNS.some((pattern) => pattern.test(text))
}

export function reloadForStaleChunk(now: number = Date.now()): boolean {
  if (typeof window === "undefined") return false
  let last = 0
  try {
    last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0)
  } catch {
    last = 0
  }
  if (now - last < RELOAD_COOLDOWN_MS) return false
  try {
    window.sessionStorage.setItem(RELOAD_KEY, String(now))
  } catch {
    return false
  }
  window.location.reload()
  return true
}
