import { describe, expect, it } from "vitest"
import { AREA_SIZES, AREA_SIZE_PRESETS, areaSizeBounds } from "@/lib/area-size"
import { boundaryGridKeys } from "@/lib/deck-triggers"
import { bngBoxFromBounds, gridKeyToLatLng } from "@/lib/road-data"
import { POI_CATEGORIES } from "@/lib/poi-categories"
import { type Post, postKey } from "@/lib/race"
import { choosePosts, nextPostChoices } from "@/server/race-board"

describe("playing area", () => {
  it.each(AREA_SIZES)("matches the displayed dimensions for %s", size => {
    const preset = AREA_SIZE_PRESETS[size]
    const bounds = areaSizeBounds(51.761, -1.242, size)
    const box = bngBoxFromBounds(bounds)
    expect(box.maxE - box.minE + 1000).toBe(preset.widthKm * 1000)
    expect(box.maxN - box.minN + 1000).toBe(preset.heightKm * 1000)
    const edge = boundaryGridKeys(bounds)
    expect(new Set(edge).size).toBe(2 * (preset.widthKm + preset.heightKm) - 4)
    expect(edge.length).toBe(new Set(edge).size)
  })

  function post(index: number, square: number): Post {
    const [lat, lng] = gridKeyToLatLng((500000 + 1000 * square) + "-225000")
    return { category: POI_CATEGORIES[index], name: null, osmId: index * 10 + square, lat, lng }
  }

  it("keeps scarce squares free for later colours", () => {
    const available = [post(0, 0), post(0, 1), post(1, 0), post(2, 2), post(3, 3), post(4, 4)]
    const chosen = choosePosts(available)!
    expect(chosen.map(p => p.category)).toEqual(POI_CATEGORIES)
    expect(new Set(chosen.map(postKey)).size).toBe(5)
    expect(chosen[0]).toEqual(post(0, 1))
    expect(choosePosts(available, [post(0, 0)])).toBeNull()
    expect(nextPostChoices(available, [])).toEqual([post(0, 1)])
    expect(nextPostChoices(available, [post(0, 1)])).toEqual([post(1, 0)])
  })

  it("protects a shared pair of squares even when neither remaining colour has a single option", () => {
    const available = [post(0, 1), post(0, 2), post(0, 3), post(1, 1), post(1, 2), post(2, 1), post(2, 2), post(3, 4), post(4, 5)]
    expect(nextPostChoices(available, [])).toEqual([post(0, 3)])
  })

  it("offers every valid alternative and preserves different places in the same square", () => {
    const tower = post(0, 0)
    const spires = [post(1, 1), post(1, 2), { ...post(1, 2), osmId: 499 }]
    const available = [tower, post(1, 0), ...spires, post(2, 1), post(2, 2), post(3, 3), post(4, 4)]
    expect(nextPostChoices(available, [tower])).toEqual(spires)
    expect(nextPostChoices(available, choosePosts(available)!)).toEqual([])
  })

  it("rejects five categories that only occupy four distinct road squares", () => {
    const impossible = [post(0, 0), post(1, 0), post(2, 2), post(3, 3), post(4, 4)]
    expect(choosePosts(impossible)).toBeNull()
    expect(nextPostChoices(impossible, [])).toEqual([])
  })
})
