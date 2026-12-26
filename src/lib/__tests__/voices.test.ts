import { describe, expect, it } from "vitest"
import { Phrasing } from "@/lib/route-pickups"
import { accentVoice, chosenVoice, rankedVoices, voiceLabel } from "@/lib/voices"

const voice = (name: string, lang: string) => ({ name, lang, voiceURI: name })
const device = [
  voice("Zarvox", "en-US"), voice("Thomas", "fr-FR"), voice("Eddy (English (United Kingdom))", "en-GB"),
  voice("Moira", "en-IE"), voice("Daniel", "en_GB"), voice("Serena (Premium)", "en-GB"),
]

describe("choosing a voice", () => {
  it("puts natural British voices first and novelty voices last", () => {
    expect(rankedVoices(device).map(v => v.name)).toEqual(["Serena (Premium)", "Daniel", "Eddy (English (United Kingdom))", "Moira", "Zarvox"])
  })
  it("keeps the player's choice, or the best voice when this device lacks it", () => {
    expect(chosenVoice(device, "Moira")?.name).toBe("Moira")
    expect(chosenVoice(device, "Someone else")?.name).toBe("Serena (Premium)")
    expect(chosenVoice([], null)).toBeNull()
  })
  it("matches Irish and Scottish wording to an accent the device has", () => {
    expect(accentVoice(device, Phrasing.IRISH)?.name).toBe("Moira")
    expect(accentVoice(device, Phrasing.SCOTTISH)).toBeNull()
    expect(accentVoice([...device, voice("Fiona", "en-GB-u-sd-gbsct")], Phrasing.SCOTTISH)?.name).toBe("Fiona")
    expect(accentVoice(device, Phrasing.BLACK_COUNTRY)).toBeNull()
  })
  it("shows short names with their accent", () => {
    expect(device.map(voiceLabel).slice(2, 5)).toEqual(["Eddy", "Moira · Ireland", "Daniel"])
  })
})
