import { describe, expect, it } from "vitest"
import { landingOptions, spreadBadges, turnPanelPosition } from "@/lib/turn-panel"

const layout = {
  map: { width: 390, height: 780, top: 8 },
  panel: { width: 364, height: 124 },
  car: { x: 200, y: 365 }, carSize: 60,
  route: [{ x: 200, y: 420 }],
  manual: null, chat: null,
}

describe("floating controls", () => {
  it("leaves the car and route clear on a phone", () => {
    const p = turnPanelPosition(layout)
    expect(p.y + layout.panel.height).toBeLessThan(layout.car.y - 40)
    expect(p.x).toBeGreaterThanOrEqual(8)
    expect(p.x + layout.panel.width).toBeLessThan(390)
  })

  it("finds a gap between a crowded route and the chat button on a phone", () => {
    const phone = {
      ...layout,
      carSize: 120,
      route: [{ x: 65, y: 293 }, { x: 197, y: 249 }, { x: 240, y: 205 }, { x: 330, y: 470 }],
      chat: { x: 320, y: 706, width: 68, height: 68 },
    }
    const p = turnPanelPosition(phone)
    expect(p.y).toBeGreaterThan(498)
    expect(p.y + phone.panel.height).toBeLessThan(phone.chat.y)
  })

  it("keeps space for the recommendation above a landing square", () => {
    const p = turnPanelPosition({ ...layout, route: [{ x: 60, y: 268 }, { x: 330, y: 417 }] })
    expect(p.y).toBeGreaterThanOrEqual(72)
    expect(p.y + layout.panel.height).toBeLessThanOrEqual(268 - 46)
  })

  it("keeps a dragged panel accessible after a resize", () => {
    expect(turnPanelPosition({ ...layout, manual: { x: 940, y: -100 } })).toEqual({ x: 18, y: 8 })
  })

  it("keeps every route number readable when the squares are tiny", () => {
    const crowded = Array.from({ length: 12 }, (_, i) => ({ x: 100 + i % 4 * 6, y: 100 + Math.floor(i / 4) * 6 }))
    const spots = spreadBadges(crowded, 30)
    expect(spots[0]).toEqual(crowded[0])
    spots.forEach((a, i) => spots.slice(i + 1).forEach(b => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(30)))
  })

  it("leaves route numbers on their squares when there is room", () => {
    const apart = [{ x: 0, y: 0 }, { x: 90, y: 0 }]
    expect(spreadBadges(apart, 30)).toEqual(apart)
  })

  it("uses the chosen route number when two options land in the same square", () => {
    expect([...landingOptions(["a", "b", "a"], 2)]).toEqual([["b", 1], ["a", 2]])
  })
})
