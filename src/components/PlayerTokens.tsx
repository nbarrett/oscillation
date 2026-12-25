"use client"

import { type Player } from "@/stores/game-store"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"
import { CATEGORY_TO_COLOUR, POI_CATEGORIES, POST_NAMES } from "@/lib/poi-categories"
import { cn } from "@/lib/cn"
import { PostToken } from "./PostToken"

export default function PlayerTokens({ player, labelled = false }: { player: Player; labelled?: boolean }) {
  const icons = useCategoryIconSvgs()
  const tokens = POI_CATEGORIES.map(category => ({ category, count: player.tokens?.[CATEGORY_TO_COLOUR[category]] ?? 0 }))
  const collected = tokens.filter(token => token.count > 0).length

  return (
    <span className={cn("flex justify-between gap-2", labelled ? "items-start" : "items-center")}>
      {tokens.map(({ category, count }) => {
        const description = POST_NAMES[category] + ": " + (count > 1 ? count + " collected" : count ? "collected" : "still needed")
        return (
          <span key={category} title={description} className={cn("relative flex flex-col items-center gap-1", labelled && "min-w-0 flex-1")}>
            <span className="relative">
              <PostToken category={category} held={count > 0} size={labelled ? 34 : 28} icon={icons[category]} />
              {count > 1 && <span aria-hidden="true" className="absolute -right-2 -top-1.5 rounded-full bg-foreground px-1 text-[10px] font-bold leading-4 text-background">×{count}</span>}
            </span>
            {labelled && <span aria-hidden="true" className={cn("text-center text-[11px] leading-tight", count ? "font-bold" : "text-muted-foreground")}>{POST_NAMES[category]}</span>}
            <span className="sr-only">{description}</span>
          </span>
        )
      })}
      {!labelled && <strong className="text-xs tabular-nums" aria-label={collected + " of " + tokens.length + " tokens collected"}>{collected}/{tokens.length}</strong>}
    </span>
  )
}
