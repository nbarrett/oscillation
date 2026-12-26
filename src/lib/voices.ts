import { Phrasing } from "@/lib/route-pickups"

export type VoiceChoice = Pick<SpeechSynthesisVoice, "name" | "lang" | "voiceURI">

export enum VoiceGroup {
  BRITISH = "British",
  OTHER = "Other accents",
  FUN = "Just for fun",
}

const NATURAL = /premium|natural|enhanced|neural|google|siri/i
const BASIC = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i
const FUN = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i

function region(voice: VoiceChoice) {
  return voice.lang.replace("_", "-").toLowerCase()
}

export function voiceGroup(voice: VoiceChoice): VoiceGroup {
  if (FUN.test(voice.name)) return VoiceGroup.FUN
  return region(voice).startsWith("en-gb") ? VoiceGroup.BRITISH : VoiceGroup.OTHER
}

export function isNaturalVoice(voice: VoiceChoice) {
  return NATURAL.test(voice.name + " " + voice.voiceURI)
}

export function rankedVoices<T extends VoiceChoice>(voices: readonly T[]): T[] {
  const groups = Object.values(VoiceGroup)
  const score = (voice: T) => groups.indexOf(voiceGroup(voice)) * 10 + (isNaturalVoice(voice) ? 0 : BASIC.test(voice.name) ? 2 : 1)
  return voices.filter(voice => region(voice).startsWith("en")).sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
}

export function chosenVoice<T extends VoiceChoice>(voices: readonly T[], preferred: string | null): T | null {
  return voices.find(voice => voice.voiceURI === preferred) ?? rankedVoices(voices)[0] ?? null
}

export function accentVoice<T extends VoiceChoice>(voices: readonly T[], phrasing: Phrasing): T | null {
  const ranked = rankedVoices(voices)
  if (phrasing === Phrasing.IRISH) return ranked.find(voice => region(voice).startsWith("en-ie")) ?? null
  if (phrasing === Phrasing.SCOTTISH) return ranked.find(voice => /fiona|scot|gbsct/i.test([voice.name, voice.lang, voice.voiceURI].join(" "))) ?? null
  return null
}

export function voiceLabel(voice: VoiceChoice) {
  const accents = new Intl.DisplayNames("en-GB", { type: "region" })
  const country = region(voice).split("-")[1]?.toUpperCase()
  const name = voice.name.replace(/\s*\(English \([^)]*\)\)/, "")
  const accent = voiceGroup(voice) === VoiceGroup.OTHER && country?.length === 2 ? " · " + accents.of(country) : ""
  return name + accent
}
