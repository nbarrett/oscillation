import { describe, expect, it } from "vitest"
import { turnChoices, watchedChoice } from "@/lib/race"
import { type ObstructionToken } from "@/lib/card-decks"

const race = { blocks: [] as ObstructionToken[], rides: [] as string[], routes: [["1000-1000", "2000-1000"], ["1000-1000", "1000-2000"]] }
const block = (gridKey: string, color: string) => ({ gridKey, color }) as ObstructionToken

describe("watching another player choose", () => {
  it("follows the route the driver is considering", () => {
    expect(watchedChoice(race, turnChoices(race)[1])).toBe(1)
  })
  it("tells apart two blocks on the same square", () => {
    const blocking = { ...race, blocks: [block("1000-1000", "blue"), block("1000-1000", "green")] }
    expect(watchedChoice(blocking, turnChoices(blocking)[1])).toBe(1)
  })
  it("follows free rides", () => {
    const riding = { ...race, rides: ["5000-5000", "6000-6000"] }
    expect(watchedChoice(riding, ["6000-6000"])).toBe(1)
  })
  it("shows the first option when nothing current has been shared", () => {
    expect(watchedChoice(race, null)).toBe(0)
    expect(watchedChoice(race, ["9000-9000"])).toBe(0)
  })
})
