"use client"

import { useState } from "react"
import { Check, Flag, MapPin } from "lucide-react"
import { pluraliseWithCount } from "@/lib/utils"
import { useGameStore } from "@/stores/game-store"
import { CATEGORY_TO_COLOUR, POST_NAMES, POI_CATEGORIES, type PoiCategory } from "@/lib/poi-categories"
import { colouredSvg, POI_COLOURS } from "@/stores/poi-icons"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"
import { Tooltip, TooltipTrigger, TooltipContent, TooltipPortal, TooltipArrow } from "@/components/ui/tooltip"
import { cn } from "@/lib/cn"

export default function GameObjectives({ onOpen = null }: { onOpen?: (() => void) | null }) {
  const selected = useGameStore(s => s.selectedPois)
  const player = useGameStore(s => s.players.find(p => p.name === s.localPlayerName))
  const [hovered, setHovered] = useState<PoiCategory | null>(null)
  const icons = useCategoryIconSvgs()
  const tokens = new Set(player?.visitedPois)
  const posts = POI_CATEGORIES.map(category => {
    const poi = selected?.find(p => p.category === category)
    const held = tokens.has(category + ":" + poi?.osmId)
    return { category, name: poi?.name, held }
  })
  const collected = posts.filter(p => p.held)
  const needed = posts.filter(p => !p.held)
  const count = collected.length + "/" + posts.length

  function token(category: PoiCategory, held: boolean, size: number) {
    const colour = POI_COLOURS[category]
    return (
      <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-full border-2 bg-white shadow-[inset_0_-3px_3px_#0002,0_2px_3px_#0002]"
        style={{ backgroundColor: held ? colour : "white", borderColor: colour, width: size, height: size }}>
        {held ? <Check size={size * 0.6} strokeWidth={4} color="white" /> : <span dangerouslySetInnerHTML={{ __html: colouredSvg(icons[category], colour, size * 0.66) }} />}
      </span>
    )
  }

  const checklist = (
    <div className="text-foreground">
      <div className="flex items-center justify-between gap-3">
        <strong className="text-base font-extrabold tracking-tight">Your tokens</strong>
        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{count} collected</span>
      </div>
      <div className="mt-3 flex gap-1.5" aria-hidden="true">
        {posts.map(({ category, held }) => (
          <span key={category} className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: POI_COLOURS[category], opacity: held ? 1 : 0.16 }} />
        ))}
      </div>
      {[needed, collected].map(items => !!items.length && (
        <div key={items === needed ? "needed" : "collected"} className="mt-4">
          <h3 className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{items === needed ? "Still needed" : "Collected"}</h3>
          {items.map(({ category, held, name }) => (
            <div key={category} className={cn("-mx-2 flex items-center gap-2.5 rounded-xl px-2 py-1.5", category === hovered && "bg-primary/8")}>
              {token(category, held, 34)}
              <div className="min-w-0 flex-1 leading-tight">
                <strong className="block text-sm">{POST_NAMES[category]}</strong>
                {name && name !== POST_NAMES[category] && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]">{name}</span>}
              </div>
              <span className="flex w-16 shrink-0 items-center justify-end gap-2 text-xs font-semibold capitalize">
                {CATEGORY_TO_COLOUR[category]}
                <span className="size-2.5 rounded-full ring-1 ring-black/10" style={{ background: POI_COLOURS[category] }} />
              </span>
            </div>
          ))}
        </div>
      ))}
      <div className="mt-3 flex items-center gap-2 border-t pt-3 text-xs font-semibold">
        <Flag size={16} className="shrink-0 text-os-pink" fill="currentColor" />
        {needed.length ? pluraliseWithCount(needed.length, "colour") + " to go before the finish." : "All five collected. Head to the finish!"}
      </div>
    </div>
  )

  if (!onOpen) return checklist

  return (
    <Tooltip delayDuration={150} onOpenChange={open => { if (!open) setHovered(null) }}>
      <TooltipTrigger asChild>
        <button className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold" onClick={onOpen}
          aria-label={count + " tokens"} onPointerLeave={() => setHovered(null)}>
          <MapPin size={16} />{count} <span className="hidden sm:inline">tokens</span>
          <span className="ml-3 hidden items-center gap-2 lg:flex">
            {posts.map(({ category, held }) => (
              <span key={category} className="flex items-center gap-1.5 rounded-lg py-1 hover:bg-white/10"
                onPointerEnter={() => setHovered(category)} onPointerLeave={() => setHovered(null)}>
                {token(category, held, 28)}
                <span className="hidden text-xs xl:inline">{POST_NAMES[category]}</span>
              </span>
            ))}
            <span className={cn("inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold", !needed.length ? "bg-os-pink text-white" : "opacity-80")}>
              <Flag size={14} />{!needed.length ? "Head to the finish" : "Finish"}
            </span>
          </span>
        </button>
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent side="bottom" sideOffset={9} collisionPadding={12}
          className="z-[5000] w-[396px] max-w-[calc(100vw-24px)] overflow-visible rounded-[20px] border-0 bg-card p-0 shadow-[0_12px_40px_#19104136,0_2px_6px_#18102c25]">
          <div className="max-h-[calc(100dvh-94px)] overflow-y-auto overscroll-contain p-4 sm:p-5">{checklist}</div>
          <TooltipArrow width={18} height={9} className="fill-card" />
        </TooltipContent>
      </TooltipPortal>
    </Tooltip>
  )
}
