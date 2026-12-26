"use client"

import { useSyncExternalStore } from "react"
import { Play } from "lucide-react"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { PHRASEBOOKS, Phrasing } from "@/lib/route-pickups"
import { speak } from "@/lib/sounds"
import { accentVoice, chosenVoice, rankedVoices, VoiceGroup, voiceGroup, voiceLabel } from "@/lib/voices"

const SELECT = "h-10 min-w-0 rounded-xl border bg-card px-3 text-sm font-semibold"
const NONE: SpeechSynthesisVoice[] = []
let known = NONE

function subscribe(update: () => void) {
  window.speechSynthesis?.addEventListener("voiceschanged", update)
  return () => window.speechSynthesis?.removeEventListener("voiceschanged", update)
}

function deviceVoices() {
  const voices = window.speechSynthesis?.getVoices() ?? NONE
  if (voices.length !== known.length || voices.some((voice, i) => voice.voiceURI !== known[i].voiceURI)) known = voices
  return known
}

function playSample() {
  speak(PHRASEBOOKS[usePoiSettingsStore.getState().phrasing].cheers[0] + " This route collects the blue token at the pub.")
}

export default function VoiceSelector() {
  const preferred = usePoiSettingsStore(s => s.voiceId)
  const setVoiceId = usePoiSettingsStore(s => s.setVoiceId)
  const phrasing = usePoiSettingsStore(s => s.phrasing)
  const setPhrasing = usePoiSettingsStore(s => s.setPhrasing)
  const available = useSyncExternalStore(subscribe, deviceVoices, () => NONE)
  const voices = rankedVoices(available)
  const chosen = chosenVoice(available, preferred)

  function choosePhrasing(value: Phrasing) {
    const match = accentVoice(available, value)
    setPhrasing(value)
    if (match) setVoiceId(match.voiceURI)
    playSample()
  }

  if (!chosen) return <p className="p-3 pl-12 text-xs text-muted-foreground">This device has no English voices to choose from.</p>

  return (
    <div className="flex flex-wrap items-center gap-2 p-3 pl-11 sm:pl-12">
      <select aria-label="Voice" value={chosen.voiceURI} onChange={event => { setVoiceId(event.target.value); playSample() }}
        className={SELECT + " flex-1"}>
        {Object.values(VoiceGroup).map(group => {
          const options = voices.filter(voice => voiceGroup(voice) === group)
          return options.length ? (
            <optgroup key={group} label={group}>
              {options.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voiceLabel(voice)}</option>)}
            </optgroup>
          ) : null
        })}
      </select>
      <button type="button" onClick={playSample} className="flex h-10 items-center gap-1.5 rounded-xl bg-primary/10 px-3 text-sm font-bold text-primary hover:bg-primary/15">
        <Play size={15} /> Try it
      </button>
      <select aria-label="Way of speaking" value={phrasing} onChange={event => choosePhrasing(event.target.value as Phrasing)}
        className={SELECT + " w-full"}>
        {Object.values(Phrasing).map(value => <option key={value} value={value}>{PHRASEBOOKS[value].label}</option>)}
      </select>
    </div>
  )
}
