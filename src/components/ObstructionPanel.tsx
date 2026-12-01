"use client"

import { useMemo, useState } from "react"
import { useShallow } from "zustand/react/shallow"
import { useDeckStore } from "@/stores/deck-store"
import { useGameStore } from "@/stores/game-store"
import { usePoiSettingsStore } from "@/stores/poi-settings-store"
import { OBSTRUCTION_ICON_OPTIONS, colouredSvg } from "@/stores/poi-icons"
import {
  OBSTRUCTION_TYPES,
  OBSTRUCTIONS_PER_COLOUR,
  isObstructionColor,
  obstructionType,
  type ObstructionColor,
} from "@/lib/card-decks"
import { cn } from "@/lib/cn"

const ROADBLOCK_EFFECT = "It closes one A or B road square: nobody, including you, can drive through it until it is removed."

function ObstructionIcon({ colour, size }: { colour: string; size: number }) {
  const { obstructionIconStyle, iconDetailMode } = usePoiSettingsStore(
    useShallow((s) => ({ obstructionIconStyle: s.obstructionIconStyle, iconDetailMode: s.iconDetailMode }))
  )
  const option = OBSTRUCTION_ICON_OPTIONS.find((o) => o.style === obstructionIconStyle) ?? OBSTRUCTION_ICON_OPTIONS[0]!
  const svg = iconDetailMode === "simple" ? option.simpleSvg : option.svg
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-md bg-white/90 p-0.5"
      dangerouslySetInnerHTML={{ __html: colouredSvg(svg, colour, size) }}
    />
  )
}

function remainingByColour(obstructions: { color: ObstructionColor; placedByPlayerId: string }[], playerId: string | null) {
  return Object.fromEntries(
    OBSTRUCTION_TYPES.map((type) => [
      type.color,
      OBSTRUCTIONS_PER_COLOUR - obstructions.filter((o) => o.placedByPlayerId === playerId && o.color === type.color).length,
    ])
  ) as Record<ObstructionColor, number>
}

export default function ObstructionPanel() {
  const { obstructions, isPlacingObstruction, isRemovingObstruction, setPlacingObstruction, setRemovingObstruction } = useDeckStore(
    useShallow((s) => ({
      obstructions: s.obstructions,
      isPlacingObstruction: s.isPlacingObstruction,
      isRemovingObstruction: s.isRemovingObstruction,
      setPlacingObstruction: s.setPlacingObstruction,
      setRemovingObstruction: s.setRemovingObstruction,
    }))
  )
  const playerId = useGameStore((s) => s.playerId)
  const [choseFromDoubles, setChoseFromDoubles] = useState(false)

  const remaining = useMemo(() => remainingByColour(obstructions, playerId), [obstructions, playerId])

  function finish() {
    setPlacingObstruction(null)
    setRemovingObstruction(null)
  }

  const skipButton = (label: string) => (
    <button onClick={finish} className="px-3 py-1.5 rounded-lg bg-primary-foreground text-primary text-sm font-bold">
      {label}
    </button>
  )

  if (isPlacingObstruction === "pick") {
    return (
      <div className="flex flex-col gap-2 text-left">
        <div className="text-sm md:text-base font-bold">You threw a double: place an obstruction</div>
        <div className="text-xs md:text-sm opacity-90">{ROADBLOCK_EFFECT} Use it to block another player&apos;s route.</div>
        <div className="text-xs md:text-sm font-semibold">Pick which one to place. Each colour goes on a different kind of crossing:</div>
        <div className="flex flex-col gap-1.5">
          {OBSTRUCTION_TYPES.map((type) => {
            const left = remaining[type.color]
            const disabled = left <= 0
            return (
              <button
                key={type.color}
                disabled={disabled}
                onClick={() => {
                  setChoseFromDoubles(true)
                  setPlacingObstruction(type.color)
                }}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg bg-primary-foreground/10 px-2 py-1.5 text-left border-l-4 transition-colors",
                  disabled ? "opacity-40 cursor-not-allowed" : "hover:bg-primary-foreground/20"
                )}
                style={{ borderLeftColor: type.hex }}
              >
                <ObstructionIcon colour={type.hex} size={28} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold">{type.label}</span>
                  <span className="block text-xs opacity-90">Goes {type.placement}</span>
                </span>
                <span className="text-xs font-semibold opacity-80 shrink-0">{disabled ? "none left" : `${left} left`}</span>
              </button>
            )
          })}
        </div>
        {skipButton("Skip, don't place one")}
      </div>
    )
  }

  if (isObstructionColor(isPlacingObstruction)) {
    const type = obstructionType(isPlacingObstruction)
    return (
      <div className="flex flex-col gap-2 text-left">
        <div className="flex items-center gap-2.5">
          <ObstructionIcon colour={type.hex} size={32} />
          <div className="text-sm md:text-base font-bold">Place your {type.label.toLowerCase()} obstruction</div>
        </div>
        <div className="text-xs md:text-sm">
          Tap an A or B road square on the map <span className="font-semibold">{type.placement}</span>.
        </div>
        <div className="text-xs md:text-sm opacity-90">{ROADBLOCK_EFFECT}</div>
        {choseFromDoubles && (
          <button
            onClick={() => setPlacingObstruction("pick")}
            className="text-xs underline opacity-80 hover:opacity-100 self-start"
          >
            Choose a different colour
          </button>
        )}
        {skipButton("Skip, don't place one")}
      </div>
    )
  }

  if (isRemovingObstruction) {
    const colour = isObstructionColor(isRemovingObstruction) ? isRemovingObstruction : null
    const removable = colour ? obstructions.filter((o) => o.color === colour) : obstructions
    const type = colour ? obstructionType(colour) : null
    return (
      <div className="flex flex-col gap-2 text-left">
        <div className="flex items-center gap-2.5">
          {type && <ObstructionIcon colour={type.hex} size={32} />}
          <div className="text-sm md:text-base font-bold">
            {type ? `Remove a ${type.label.toLowerCase()} obstruction` : "You threw a high double: remove an obstruction"}
          </div>
        </div>
        {removable.length > 0 ? (
          <>
            <div className="text-xs md:text-sm">
              Tap {type ? `a ${type.label.toLowerCase()}` : "any"} obstruction icon on the map to reopen that road. It goes back to its owner to use again.
            </div>
            {skipButton("Skip, leave them all")}
          </>
        ) : (
          <>
            <div className="text-xs md:text-sm">
              There {type ? `are no ${type.label.toLowerCase()} obstructions` : "are no obstructions"} on the map, so there is nothing to remove.
            </div>
            {skipButton("Carry on")}
          </>
        )}
      </div>
    )
  }

  return null
}
