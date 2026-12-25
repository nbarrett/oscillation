import { describe, expect, it } from "vitest"
import { isNaturalPause, NO_VERSION, trackVersion, type PageActivity } from "@/lib/app-update"

const watching: PageActivity = { inGame: true, hasForm: true, occupied: false, myTurn: false, rolled: false, hidden: false, idleMs: 5_000 }

describe("noticing a new version", () => {
  const versions = (...seen: string[]) => seen.reduce(trackVersion, NO_VERSION).ready

  it("waits until the new version has been seen twice in a row", () => {
    expect(versions("old", "old")).toBe(false)
    expect(versions("old", "new")).toBe(false)
    expect(versions("old", "new", "old", "new")).toBe(false)
    expect(versions("old", "new", "new")).toBe(true)
  })
})

describe("choosing when to refresh", () => {
  it("refreshes a spectator after a short pause", () => {
    expect(isNaturalPause(watching)).toBe(true)
    expect(isNaturalPause({ ...watching, idleMs: 1_000 })).toBe(false)
  })
  it("gives the player whose go it is longer and never interrupts a route choice", () => {
    expect(isNaturalPause({ ...watching, myTurn: true })).toBe(false)
    expect(isNaturalPause({ ...watching, myTurn: true, idleMs: 25_000 })).toBe(true)
    expect(isNaturalPause({ ...watching, myTurn: true, rolled: true, idleMs: 600_000 })).toBe(false)
  })
  it("never interrupts something in progress, even in the background", () => {
    expect(isNaturalPause({ ...watching, occupied: true, hidden: true, idleMs: 600_000 })).toBe(false)
  })
  it("leaves setup forms alone", () => {
    expect(isNaturalPause({ ...watching, inGame: false, hidden: true, idleMs: 600_000 })).toBe(false)
    expect(isNaturalPause({ ...watching, inGame: false, hasForm: false })).toBe(true)
  })
})
