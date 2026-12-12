"use client"

import { useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { Marker } from "react-leaflet"
import L from "leaflet"
import { Lightbulb, Star } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipPortal, TooltipArrow } from "@/components/ui/tooltip"
import { gridKeyToCenter } from "@/lib/grid-polygon"
import { type RouteHint as Advice } from "@/lib/race"
import { CATEGORY_TO_COLOUR, POST_NAMES } from "@/lib/poi-categories"
import { pluraliseWithCount } from "@/lib/utils"

function explanation(hint: Advice) {
  if (hint.won) return "All five colours and the finish in one go. Put the kettle on!"
  const reasons: string[] = []
  if (hint.collected.length) {
    const pickups = hint.collected.map(c => CATEGORY_TO_COLOUR[c] + " at the " + POST_NAMES[c].toLowerCase())
    const list = new Intl.ListFormat("en-GB").format(pickups)
    reasons.push((pickups.length > 1 ? "Jackpot! " : "") + "Bag " + list + "!")
  }
  if (hint.exit) reasons.push("There’s an edge card at the end, so buckle up!")
  else if (hint.distance !== null) {
    const target = hint.target ? "the " + POST_NAMES[hint.target].toLowerCase() : "the finish"
    const distance = pluraliseWithCount(hint.distance, "square")
    reasons.push(hint.collected.length ? "Then about " + distance + " to " + target + "." : "You’ll be about " + distance + " from " + target + ".")
  }
  if (hint.tied) reasons.push("It’s a tie for top pick. Your call!")
  return reasons.join(" ") || "This keeps you on the board while you wait for a colour to free up."
}

export default function RouteHint({ target, hint }: { target: string; hint: Advice }) {
  const [open, setOpen] = useState(false)
  const anchor = useMemo(() => document.createElement("div"), [])
  const icon = useMemo(() => L.divIcon({ html: anchor, className: "route-tip", iconSize: [34, 34], iconAnchor: [-1, 41] }), [anchor])
  return (
    <>
      <Marker position={gridKeyToCenter(target)} icon={icon} keyboard={false} zIndexOffset={1400} />
      {createPortal(
        <Tooltip delayDuration={120} open={open} onOpenChange={setOpen}>
          <TooltipTrigger asChild>
            <button type="button" aria-label="Why route 1 is recommended" className="grid size-[34px] cursor-help place-items-center rounded-full border-[3px] border-white bg-amber-300 text-[#402b05] shadow-md transition-transform hover:scale-110 focus-visible:outline-3 focus-visible:outline-os-purple"
              onClick={event => {
                event.preventDefault()
                event.stopPropagation()
                setOpen(true)
              }}>
              <Star size={17} fill="currentColor" />
            </button>
          </TooltipTrigger>
          <TooltipPortal>
            <TooltipContent sideOffset={8} collisionPadding={14} className="z-[5000] w-72 max-w-[calc(100vw-28px)] overflow-visible rounded-2xl border-none bg-card p-4 shadow-xl">
              <span className="flex items-center gap-2 font-extrabold text-primary"><Lightbulb size={17} />Co-driver’s pick · Route 1</span>
              <span className="mt-1.5 block text-sm leading-snug">{explanation(hint)}</span>
              <TooltipArrow width={16} height={8} className="fill-card" />
            </TooltipContent>
          </TooltipPortal>
        </Tooltip>,
        anchor
      )}
    </>
  )
}
