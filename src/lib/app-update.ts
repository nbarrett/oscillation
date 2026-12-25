export const WATCHING_PAUSE_MS = 4_000
export const OWN_TURN_PAUSE_MS = 20_000

const UPDATED_KEY = "oscillation:updated"

export interface PageActivity {
  inGame: boolean
  hasForm: boolean
  occupied: boolean
  myTurn: boolean
  rolled: boolean
  hidden: boolean
  idleMs: number
}

export interface VersionWatch {
  current: string | null
  candidate: string | null
  ready: boolean
}

export const NO_VERSION: VersionWatch = { current: null, candidate: null, ready: false }

export function trackVersion(watch: VersionWatch, seen: string): VersionWatch {
  if (watch.current === null) return { ...watch, current: seen }
  if (seen === watch.current) return { ...watch, candidate: null, ready: false }
  return { ...watch, candidate: seen, ready: seen === watch.candidate }
}

export function isNaturalPause({ inGame, hasForm, occupied, myTurn, rolled, hidden, idleMs }: PageActivity) {
  if (occupied || (!inGame && hasForm)) return false
  if (hidden) return true
  if (inGame && myTurn) return !rolled && idleMs >= OWN_TURN_PAUSE_MS
  return idleMs >= WATCHING_PAUSE_MS
}

export async function liveVersion(): Promise<string | null> {
  try {
    const response = await fetch("/api/version", { cache: "no-store" })
    if (!response.ok) return null
    const { version } = await response.json()
    return typeof version === "string" ? version : null
  } catch {
    return null
  }
}

export function reloadForUpdate() {
  try {
    window.sessionStorage.setItem(UPDATED_KEY, "true")
  } finally {
    window.location.reload()
  }
}

export function justUpdated() {
  const updated = window.sessionStorage.getItem(UPDATED_KEY) !== null
  window.sessionStorage.removeItem(UPDATED_KEY)
  return updated
}
