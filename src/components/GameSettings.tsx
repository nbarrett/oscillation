"use client"

import { useCallback, useRef, useState } from "react"
import { ArrowLeft, CarFront, ChevronRight, Gauge, Map, MapPinned, MessageCircle, Palette, Route, Star, UserRound, Volume2, type LucideIcon } from "lucide-react"
import { useGameStore } from "@/stores/game-store"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { useMapStore, showsExplorerMap } from "@/stores/map-store"
import { useCarStore, carLabelForStyle } from "@/stores/car-store"
import { cn } from "@/lib/cn"
import { Slider } from "./ui/slider"
import { ThemeToggle } from "./ui/theme-toggle"
import { AuthDialog } from "./auth/auth-dialog"
import { UserMenu } from "./auth/user-menu"
import ProfileSelector from "./ProfileSelector"
import MapLayerSelector from "./MapLayerSelector"
import MappingProviderSelector from "./MappingProviderSelector"
import StartingPositionSelector from "./StartingPositionSelector"
import CarIconSelector from "./CarIconSelector"
import PubIconSelector from "./PubIconSelector"
import SpireIconSelector from "./ChurchIconSelector"
import TowerIconSelector from "./TowerIconSelector"
import PhoneIconSelector from "./PhoneIconSelector"
import SchoolIconSelector from "./SchoolIconSelector"
import ObstructionIconSelector from "./ObstructionIconSelector"
import IconDetailToggle from "./IconDetailToggle"
import VoiceSelector from "./VoiceSelector"
import MapPositions from "./MapPositions"

interface SwitchProps {
  label: string
  detail: string
  icon: LucideIcon
  checked: boolean
  onChange: (value: boolean) => void
}

function SettingSwitch({ label, detail, icon: Icon, checked, onChange }: SwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-3 p-3 text-left hover:bg-primary/5 sm:px-4">
      <Icon className="shrink-0 text-primary" size={19} />
      <span className="mr-auto">
        <strong className="block text-sm">{label}</strong>
        <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>
      </span>
      <span className={cn("flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors", checked ? "bg-primary" : "bg-muted-foreground/50")}>
        <span className={cn("size-5 rounded-full bg-card shadow-sm transition-transform", checked && "translate-x-5")} />
      </span>
    </button>
  )
}

export default function GameSettings() {
  const [section, setSection] = useState<string | null>(null)
  const focusBack = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return
    button.closest("section")?.scrollIntoView({ block: "start" })
    button.focus({ preventScroll: true })
  }, [])
  const lastSection = useRef<string | null>(null)
  const routeHints = usePoiSettingsStore(s => s.routeHints)
  const setRouteHints = usePoiSettingsStore(s => s.setRouteHints)
  const sounds = usePoiSettingsStore(s => s.sounds)
  const setSounds = usePoiSettingsStore(s => s.setSounds)
  const voice = usePoiSettingsStore(s => s.voice)
  const setVoice = usePoiSettingsStore(s => s.setVoice)
  const calmMap = useMapStore(s => s.calmMap)
  const setCalmMap = useMapStore(s => s.setCalmMap)
  const explorer = useMapStore(showsExplorerMap)
  const all = useGameStore(s => s.showAllRoutes)
  const setAll = useGameStore(s => s.setShowAllRoutes)
  const pace = useGameStore(s => s.botDelay)
  const setPace = useGameStore(s => s.setBotDelay)
  const host = useGameStore(s => s.playerId === s.creatorPlayerId)
  const car = useCarStore(s => carLabelForStyle(s.preferredCar))

  const groups = [
    {
      name: "Map & display", icon: Map, content: (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-muted px-3 text-sm font-semibold">Light or dark theme<ThemeToggle /></div>
          <MappingProviderSelector />
          <MapLayerSelector />
          <MapPositions />
        </div>
      ),
    },
    {
      name: "Your car", icon: CarFront, content: (
        <div className="space-y-4">
          <CarIconSelector />
          <p className="text-xs text-muted-foreground">{car} is your preferred car for new games. Cars shrink as you zoom out to keep the squares clear.</p>
          <details className="rounded-xl border px-4">
            <summary className="cursor-pointer py-3 text-sm font-semibold">Driving defaults</summary>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] items-end gap-4 pb-4">
              <ProfileSelector />
              <StartingPositionSelector />
            </div>
          </details>
        </div>
      ),
    },
    {
      name: "Map symbols", icon: MapPinned, content: (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] gap-4">
          <div className="col-span-full"><IconDetailToggle /></div>
          <TowerIconSelector /><SpireIconSelector /><PhoneIconSelector /><SchoolIconSelector /><PubIconSelector /><ObstructionIconSelector />
        </div>
      ),
    },
  ]
  const current = groups.find(group => group.name === section)

  if (current) {
    return (
      <section aria-label={current.name} className="scroll-mt-4 space-y-4 sm:scroll-mt-6">
        <div className="game-settings-heading sticky -top-4 z-10 flex items-center gap-3 border-b bg-card py-2 sm:-top-6">
          <button type="button" aria-label="Back to all settings" ref={focusBack}
            className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary hover:bg-primary/15" onClick={() => setSection(null)}>
            <ArrowLeft size={19} />
          </button>
          <h3 className="text-lg font-bold tracking-tight">{current.name}</h3>
        </div>
        {current.content}
      </section>
    )
  }

  return (
    <div className="space-y-4">
      <div className="divide-y overflow-hidden rounded-2xl border bg-card">
        <SettingSwitch label="Co-driver hints" detail="Show a gold star on the recommended route." icon={Star} checked={routeHints} onChange={setRouteHints} />
        <SettingSwitch label="Show all routes" detail="Compare every possible path on the map." icon={Route} checked={all} onChange={setAll} />
        <SettingSwitch label="Sounds" detail="Tyres, bells and cheering, on this device only." icon={Volume2} checked={sounds} onChange={setSounds} />
        <SettingSwitch label="Spoken routes" detail="On your go, a voice says what each route collects." icon={MessageCircle} checked={voice} onChange={setVoice} />
        {voice && <VoiceSelector />}
        {explorer && <SettingSwitch label="Calmer Explorer map" detail="Soften the map so A and B roads stand out. Turn off for full colour." icon={Palette} checked={calmMap} onChange={setCalmMap} />}
        <div className="p-3 sm:px-4">
          <div className="flex items-center gap-3">
            <Gauge size={19} className="text-primary" />
            <strong className="mr-auto text-sm">Bot speed</strong>
            {host && <output className="rounded-lg bg-primary/10 px-2 py-1 text-xs font-bold text-primary tabular-nums">{pace / 1000}s per action</output>}
          </div>
          {host ? (
            <div className="mt-3 flex items-center gap-3 text-xs font-medium text-muted-foreground">
              Slower
              <Slider aria-label="Bot speed" aria-valuetext={pace / 1000 + " seconds per action"} min={1} max={6} step={0.5} value={[7 - pace / 1000]} onValueChange={([value]) => setPace((7 - value) * 1000)} />
              Faster
            </div>
          ) : <p className="ml-8 mt-1 text-xs text-muted-foreground">The host sets the pace for everyone.</p>}
        </div>
      </div>
      <div className="divide-y overflow-hidden rounded-2xl border">
        {groups.map(({ name, icon: Icon }) => (
          <button key={name} type="button" ref={button => {
            if (button && lastSection.current === name) {
              button.focus()
              lastSection.current = null
            }
          }} className="flex w-full items-center gap-3 p-3 text-left text-sm font-bold hover:bg-primary/5 sm:px-4"
            onClick={() => { lastSection.current = name; setSection(name) }}>
            <Icon size={19} className="text-primary" />{name}
            <ChevronRight size={16} className="ml-auto text-muted-foreground" />
          </button>
        ))}
        <div className="flex items-center gap-3 px-3 py-2 text-sm font-bold sm:px-4 [&_button_span]:inline">
          <UserRound size={19} className="text-primary" />
          <span className="mr-auto">Account</span>
          <AuthDialog /><UserMenu />
        </div>
      </div>
    </div>
  )
}
