import { describe, expect, it } from "vitest"
import { uniqueFeatures } from "@/server/os-roads"

function road(id: number, end: number) {
  return { geometry: { type: "LineString", coordinates: [[51, -1], [51, end]] }, properties: { OBJECTID: id } }
}

describe("road tiles", () => {
  it("keeps different roads that share a number across data releases", () => {
    expect(uniqueFeatures([road(7, -1.1), road(7, -1.2)])).toHaveLength(2)
  })

  it("drops the repeat of a road that crosses two tiles", () => {
    expect(uniqueFeatures([road(7, -1.1), road(9, -1.1)])).toHaveLength(1)
  })
})
