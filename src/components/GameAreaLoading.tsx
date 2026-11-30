"use client"

import Image from "next/image"
import { useEffect, useState } from "react"
import { Check, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { carImageForStyle } from "@/stores/car-store"
import { type Player } from "@/stores/game-store"
import { POI_COLOURS, PUB_ICON_OPTIONS, SPIRE_ICON_OPTIONS, TOWER_ICON_OPTIONS, PHONE_ICON_OPTIONS, SCHOOL_ICON_OPTIONS } from "@/stores/poi-icons"
import { colours } from "@/lib/utils"

const ROAD_PATH = "M 420 150 C 360 150, 340 100, 290 105 S 210 175, 150 160 S 70 95, -20 120"
const RIVER_PATH = "M 60 -10 C 90 50, 40 100, 110 140 S 170 230, 140 260"

const POIS = [
  { key: "pub", label: "Pubs", svg: PUB_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.pub, left: 72, top: 22 },
  { key: "spire", label: "Churches with spires", svg: SPIRE_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.spire, left: 22, top: 30 },
  { key: "tower", label: "Churches with towers", svg: TOWER_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.tower, left: 52, top: 74 },
  { key: "phone", label: "Phone boxes", svg: PHONE_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.phone, left: 86, top: 70 },
  { key: "school", label: "Schools", svg: SCHOOL_ICON_OPTIONS[0]!.svg, colour: POI_COLOURS.school, left: 38, top: 58 },
]

const STEPS = [
  "Surveying the map area",
  ...POIS.map((poi) => `Finding ${poi.label.toLowerCase()}`),
  "Laying out the board",
]

const STEP_MS = 3500
const POP_CYCLE_S = 10

interface GameAreaLoadingProps {
  areaLabel: string | null
  players: Player[]
  onCancel: () => void
}

export default function GameAreaLoading({ areaLabel, players, onCancel }: GameAreaLoadingProps) {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    const started = Date.now()
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 250)
    return () => window.clearInterval(timer)
  }, [])

  const activeStep = Math.min(Math.floor((elapsed * 1000) / STEP_MS), STEPS.length - 1)
  const leadCar = carImageForStyle(players[0]?.iconType ?? "")
  const minutes = Math.floor(elapsed / 60)
  const seconds = String(elapsed % 60).padStart(2, "0")

  return (
    <div className="flex-1 flex items-center justify-center py-8 px-4">
      <style>{`
        @keyframes gal-sweep { to { transform: translate(-50%, -50%) rotate(360deg); } }
        @keyframes gal-pop {
          0%, 4% { transform: translate(-50%, -50%) scale(0); opacity: 0; }
          9% { transform: translate(-50%, -50%) scale(1.25); opacity: 1; }
          13%, 88% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
          100% { transform: translate(-50%, -50%) scale(0.6); opacity: 0; }
        }
        @keyframes gal-ring {
          0%, 6% { transform: scale(0.4); opacity: 0; }
          10% { opacity: 0.9; }
          30%, 100% { transform: scale(2.4); opacity: 0; }
        }
        @keyframes gal-dash { to { stroke-dashoffset: -40; } }
        @keyframes gal-bar { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
        @keyframes gal-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
        @keyframes gal-blip { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .gal-motion, .gal-motion * { animation: none !important; }
        }
      `}</style>
      <Card className="w-full max-w-lg overflow-hidden p-0 gap-0">
        <div className="gal-motion relative aspect-[5/3] w-full overflow-hidden bg-[radial-gradient(ellipse_at_center,#2a2466_0%,#16133a_55%,#0b0a1f_100%)]">
          <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
            <defs>
              <pattern id="gal-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#8b7cf6" strokeOpacity="0.18" strokeWidth="1" />
              </pattern>
              <radialGradient id="gal-fade" cx="50%" cy="50%" r="60%">
                <stop offset="60%" stopColor="#000" stopOpacity="0" />
                <stop offset="100%" stopColor="#000" stopOpacity="0.55" />
              </radialGradient>
            </defs>
            <rect width="400" height="240" fill="url(#gal-grid)" />
            {[0, 1, 2, 3].map((ring) => (
              <ellipse key={ring} cx={300} cy={60} rx={30 + ring * 22} ry={18 + ring * 14} fill="none" stroke="#a78bfa" strokeOpacity={0.16 - ring * 0.025} strokeWidth="1.2" />
            ))}
            {[0, 1, 2].map((ring) => (
              <ellipse key={ring} cx={90} cy={200} rx={26 + ring * 20} ry={14 + ring * 12} fill="none" stroke="#a78bfa" strokeOpacity={0.14 - ring * 0.03} strokeWidth="1.2" />
            ))}
            <path d={RIVER_PATH} fill="none" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round" />
            <path d={ROAD_PATH} fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="14" strokeLinecap="round" />
            <path d={ROAD_PATH} fill="none" stroke={colours.osMapsPurple} strokeWidth="10" strokeLinecap="round" />
            <path d={ROAD_PATH} fill="none" stroke="#fde68a" strokeOpacity="0.8" strokeWidth="1.6" strokeDasharray="10 10" style={{ animation: "gal-dash 1s linear infinite" }} />
            <image href={leadCar} width="76" height="43" x="-38" y="-38">
              <animateMotion dur="9s" repeatCount="indefinite" path={ROAD_PATH} keyPoints="0;1" keyTimes="0;1" calcMode="linear" />
            </image>
            <rect width="400" height="240" fill="url(#gal-fade)" />
          </svg>

          <div
            className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[160%] rounded-full"
            style={{
              background: `conic-gradient(from 0deg, transparent 0deg, transparent 290deg, ${colours.exactEndpoint}08 320deg, ${colours.exactEndpoint}30 357deg, ${colours.exactEndpoint}dd 359.5deg, transparent 360deg)`,
              animation: "gal-sweep 4s linear infinite",
              transform: "translate(-50%, -50%)",
              mixBlendMode: "screen",
            }}
          />

          {POIS.map((poi, index) => {
            const delay = `${index * (POP_CYCLE_S / POIS.length / 1.6)}s`
            return (
              <div key={poi.key} className="absolute" style={{ left: `${poi.left}%`, top: `${poi.top}%` }}>
                <span
                  className="absolute -left-5 -top-5 h-10 w-10 rounded-full border-2"
                  style={{ borderColor: poi.colour, animation: `gal-ring ${POP_CYCLE_S}s ease-out ${delay} infinite both` }}
                />
                <div
                  className="absolute left-0 top-0 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-lg ring-2 sm:h-12 sm:w-12"
                  style={{
                    ["--tw-ring-color" as string]: poi.colour,
                    boxShadow: `0 0 18px ${poi.colour}aa`,
                    animation: `gal-pop ${POP_CYCLE_S}s cubic-bezier(.2,.9,.3,1.3) ${delay} infinite both`,
                  }}
                >
                  <span className="block h-8 w-8 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: poi.svg }} />
                </div>
              </div>
            )
          })}

          <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-emerald-300 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400" style={{ animation: "gal-blip 1.2s ease-in-out infinite" }} />
            Scanning
          </div>
          {areaLabel && (
            <div className="absolute right-3 top-3 rounded-full bg-black/45 px-3 py-1 text-[11px] font-medium text-white/85 backdrop-blur-sm">
              {areaLabel}
            </div>
          )}
          <div className="absolute bottom-3 right-3 rounded-md bg-black/45 px-2 py-0.5 font-mono text-xs tabular-nums text-white/80 backdrop-blur-sm">
            {minutes}:{seconds}
          </div>
        </div>

        <div className="relative h-1 w-full overflow-hidden bg-muted">
          <div
            className="gal-motion absolute inset-y-0 left-0 w-2/5"
            style={{ background: `linear-gradient(90deg, transparent, ${colours.osMapsPurple}, ${colours.exactEndpoint}, transparent)`, animation: "gal-bar 1.6s ease-in-out infinite" }}
          />
        </div>

        <CardContent className="space-y-5 p-5 sm:p-6">
          <div className="space-y-1 text-center">
            <h2 className="text-xl font-bold tracking-tight">Building your game board</h2>
            <p className="text-sm text-muted-foreground">
              Scouring the map for places to visit. Bigger areas can take up to a minute.
            </p>
          </div>

          <ol className="space-y-1.5">
            {STEPS.map((step, index) => {
              const done = index < activeStep
              const active = index === activeStep
              return (
                <li
                  key={step}
                  className={`flex items-center gap-3 rounded-md px-3 py-1.5 text-sm transition-colors ${active ? "bg-primary/10 font-semibold text-foreground" : done ? "text-muted-foreground" : "text-muted-foreground/50"}`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                    {done ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    )}
                  </span>
                  {step}
                </li>
              )
            })}
          </ol>

          {players.length > 0 && (
            <div className="gal-motion flex flex-wrap items-end justify-center gap-4 border-t pt-4">
              {players.map((player, index) => (
                <div key={player.name} className="flex flex-col items-center gap-1">
                  <Image
                    width={48}
                    height={28}
                    src={carImageForStyle(player.iconType)}
                    alt=""
                    className="h-7 w-12 object-contain drop-shadow"
                    style={{ animation: `gal-bob 1.4s ease-in-out ${index * 0.2}s infinite` }}
                  />
                  <span className="max-w-20 truncate text-[11px] font-medium text-muted-foreground">{player.name}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-center">
            <Button variant="outline" onClick={onCancel} className="gap-2">
              <X className="h-4 w-4" />
              Cancel
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
