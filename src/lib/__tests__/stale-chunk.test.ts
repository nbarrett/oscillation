import { describe, it, expect } from "vitest"
import { isStaleChunkError } from "@/lib/stale-chunk"

describe("isStaleChunkError", () => {
  it("recognises a webpack ChunkLoadError", () => {
    const error = new Error("Loading chunk 123 failed.")
    error.name = "ChunkLoadError"
    expect(isStaleChunkError(error)).toBe(true)
  })

  it("recognises a failed dynamic import", () => {
    expect(isStaleChunkError(new TypeError("Failed to fetch dynamically imported module: https://oscillation.fly.dev/_next/static/chunks/0jppr2mmh7jcd.js"))).toBe(true)
  })

  it("recognises a missing chunk url in a plain message", () => {
    expect(isStaleChunkError({ message: "GET /_next/static/chunks/0zkxvpsr4y304.js 404" })).toBe(true)
  })

  it("ignores ordinary errors", () => {
    expect(isStaleChunkError(new Error("Cannot read properties of null"))).toBe(false)
    expect(isStaleChunkError(null)).toBe(false)
  })
})
