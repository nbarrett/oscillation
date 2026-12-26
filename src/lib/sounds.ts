import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { chosenVoice } from "@/lib/voices"
import { type PoiCategory } from "@/lib/poi-categories"

export type SoundName = PoiCategory | "drive" | "cheer" | "chime"

interface Stage {
  context: BaseAudioContext
  output: AudioNode
  start: number
}

const BELL_PARTIALS = [[0.5, 0.45], [1, 0.6], [1.19, 0.35], [1.5, 0.2], [2, 0.3], [2.74, 0.12]]
const GLASS_PARTIALS = [[1, 0.6], [2.32, 0.35], [4.25, 0.15]]

export const SOUND_SECONDS: Record<SoundName, number> = {
  drive: 1.1, tower: 3, spire: 2.6, phone: 1.6, school: 2.2, pub: 1.3, cheer: 2.4, chime: 0.9,
}

function between(low: number, high: number) {
  return low + Math.random() * (high - low)
}

function swell({ context, output }: Stage, at: number, attack: number, length: number, level: number) {
  const gain = context.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(level, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  gain.connect(output)
  return gain
}

function strike(stage: Stage, frequency: number, at: number, length: number, level: number, partials: number[][]) {
  for (const [ratio, strength] of partials) {
    const tone = stage.context.createOscillator()
    tone.frequency.value = frequency * ratio
    tone.connect(swell(stage, at, 0.004, length / Math.sqrt(Math.max(1, ratio)), level * strength))
    tone.start(at)
    tone.stop(at + length)
  }
}

function hiss(stage: Stage, at: number, length: number, frequency: number, focus: number, attack: number, level: number) {
  const { context } = stage
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * length), context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const source = context.createBufferSource()
  source.buffer = buffer
  const filter = context.createBiquadFilter()
  filter.type = "bandpass"
  filter.frequency.value = frequency
  filter.Q.value = focus
  source.connect(filter).connect(swell(stage, at, attack, length, level))
  source.start(at)
}

function voice(stage: Stage, at: number, length: number, pitch: number, vowel: number, level: number) {
  const { context } = stage
  const tone = context.createOscillator()
  tone.type = "sawtooth"
  tone.frequency.setValueAtTime(pitch * 0.8, at)
  tone.frequency.linearRampToValueAtTime(pitch * 1.25, at + length * 0.4)
  tone.frequency.linearRampToValueAtTime(pitch * 0.9, at + length)
  const mouth = context.createBiquadFilter()
  mouth.type = "bandpass"
  mouth.frequency.value = vowel
  mouth.Q.value = 3
  tone.connect(mouth).connect(swell(stage, at, length * 0.25, length, level))
  tone.start(at)
  tone.stop(at + length)
}

function screech(stage: Stage) {
  const { context, start } = stage
  for (const pitch of [870, 1130]) {
    const tyre = context.createOscillator()
    tyre.type = "sawtooth"
    tyre.frequency.setValueAtTime(pitch * 1.1, start)
    for (let t = 0.03; t < 1; t += 0.03) {
      tyre.frequency.linearRampToValueAtTime(pitch * (1.1 - t * 0.25) * between(0.97, 1.03), start + t)
    }
    const rubber = context.createBiquadFilter()
    rubber.type = "bandpass"
    rubber.frequency.value = 1900
    rubber.Q.value = 2
    tyre.connect(rubber).connect(swell(stage, start, 0.05, 1.1, 0.7))
    tyre.start(start)
    tyre.stop(start + 1.1)
  }
  hiss(stage, start, 1.1, 2300, 4, 0.05, 1)
}

const PLAYERS: Record<SoundName, (stage: Stage) => void> = {
  drive: screech,
  tower: stage => [392, 349, 311, 233].forEach((note, i) => strike(stage, note, stage.start + i * 0.42, 1.7, 0.4, BELL_PARTIALS)),
  spire: stage => [784, 698, 659, 587, 523].forEach((note, i) => strike(stage, note, stage.start + i * 0.26, 1.4, 0.32, BELL_PARTIALS)),
  phone: stage => {
    for (const burst of [0, 0.6]) {
      for (let i = 0; i < 9; i++) strike(stage, i % 2 ? 1480 : 1245, stage.start + burst + i * 0.045, 0.28, 0.22, BELL_PARTIALS)
    }
  },
  school: stage => {
    for (let i = 0; i < 9; i++) strike(stage, i % 2 ? 1760 : 1660, stage.start + i * 0.12, 0.45, 0.24, BELL_PARTIALS)
    for (let i = 0; i < 16; i++) voice(stage, stage.start + between(0.3, 1.6), between(0.2, 0.5), between(420, 760), between(1100, 2300), 0.14)
  },
  pub: stage => {
    for (const [pitch, delay] of [[2450, 0], [2790, 0.03], [2610, 0.38]]) strike(stage, pitch, stage.start + delay, 0.85, 0.26, GLASS_PARTIALS)
  },
  chime: stage => [1047, 1319, 1568].forEach((note, i) => strike(stage, note, stage.start + i * 0.09, 0.7, 0.35, GLASS_PARTIALS)),
  cheer: stage => {
    hiss(stage, stage.start, 2.4, 1100, 0.8, 0.5, 0.8)
    hiss(stage, stage.start, 2.2, 2600, 1, 0.4, 0.35)
    for (let i = 0; i < 26; i++) voice(stage, stage.start + between(0, 0.8), between(0.7, 1.5), between(190, 520), between(700, 1500), 0.3)
  },
}

export function scheduleSound(name: SoundName, context: BaseAudioContext, start: number) {
  const output = context.createDynamicsCompressor()
  const volume = context.createGain()
  volume.gain.value = 0.6
  output.connect(volume).connect(context.destination)
  PLAYERS[name]({ context, output, start })
}

let speaker: AudioContext | null = null

export function unlockSounds() {
  if (!speaker) {
    speaker = new AudioContext()
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""))
  }
  if (speaker.state !== "running") void speaker.resume()
}

export function playSounds(names: SoundName[], gap = 0.9) {
  if (speaker?.state !== "running") return
  let start = speaker.currentTime + 0.02
  for (const name of names) {
    scheduleSound(name, speaker, start)
    start += Math.min(gap, SOUND_SECONDS[name])
  }
}

export function hush() {
  window.speechSynthesis?.cancel()
}

export function speak(text: string) {
  const voices = window.speechSynthesis
  if (!voices) return
  voices.cancel()
  const speech = new SpeechSynthesisUtterance(text)
  const voice = chosenVoice(voices.getVoices(), usePoiSettingsStore.getState().voiceId)
  speech.voice = voice
  speech.lang = voice?.lang ?? "en-GB"
  voices.speak(speech)
}
