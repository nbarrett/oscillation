"use client"

import { List } from "lucide-react"
import { useGameStore, type SelectedPoi } from "@/stores/game-store"
import { POI_CATEGORIES, POST_NAMES } from "@/lib/poi-categories"
import { colouredSvg, POI_COLOURS } from "@/stores/poi-icons"
import { postKey } from "@/lib/race"
import { trpc } from "@/lib/trpc/client"
import { Button } from "@/components/ui/button"
import { useCategoryIconSvgs } from "@/hooks/use-category-icon-svgs"

export function usePostChoices(onPicked: (() => void) | null = null) {
  const selected = useGameStore(s => s.selectedPois)
  const choices = useGameStore(s => s.poiCandidates)
  const picker = useGameStore(s => s.players[s.pickingPlayerIndex]?.name)
  const me = useGameStore(s => s.localPlayerName)
  const utils = trpc.useUtils()
  const { mutate, isPending, error } = trpc.game.pickPoi.useMutation({
    onSuccess: () => {
      onPicked?.()
      return utils.game.state.invalidate()
    },
  })
  const count = selected?.length ?? 0
  const category = POI_CATEGORIES[count]
  const available = choices ?? []
  const mine = !!me && picker === me
  function pick(p: SelectedPoi) {
    const { sessionId, playerId } = useGameStore.getState()
    if (sessionId && playerId && mine && !isPending) mutate({ sessionId, playerId, category, osmId: p.osmId })
  }
  return { available, selected, category, count, picker, mine, pick, isPending, error }
}

export default function PoiPicker({ variant, onSelect }: { variant: "strip" | "panel"; onSelect: () => void }) {
  const { available, category, count, picker, mine, pick, isPending, error } = usePostChoices(onSelect)
  const icons = useCategoryIconSvgs()
  if (!category) return null
  const heading = (
    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
      <span className="shrink-0" dangerouslySetInnerHTML={{ __html: colouredSvg(icons[category], POI_COLOURS[category], 30) }} />
      <div className="min-w-0" aria-live="polite">
        <div className="truncate text-xs text-muted-foreground">{mine ? "Choose a square" : (picker ?? "Another player") + " is choosing"}</div>
        <strong className="whitespace-nowrap text-sm">{POST_NAMES[category]} · {count + 1} of {POI_CATEGORIES.length}</strong>
      </div>
    </div>
  )
  if (variant === "strip") return (
    <div className="turn-controls">
      {heading}
      <Button className="h-11 px-3 sm:px-4" onClick={onSelect}><List className="hidden min-[360px]:block" size={18} />Places</Button>
    </div>
  )
  const places = new Map<string, SelectedPoi>()
  for (const post of available) {
    const key = post.name ? String(post.osmId) : postKey(post)
    if (!places.has(key)) places.set(key, post)
  }
  const label = (post: SelectedPoi) => post.name || POST_NAMES[category]
  return (
    <>
      {heading}
      {error && <p className="text-sm text-destructive">{error.message}</p>}
      <div className="mt-3 divide-y">
        {[...places.values()].sort((a, b) => label(a).localeCompare(label(b))).map(p => (
          <button key={p.osmId} disabled={!mine || isPending} onClick={() => pick(p)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg p-2 text-left text-sm font-semibold enabled:hover:bg-muted">
            <span className="min-w-0 [overflow-wrap:anywhere]">{label(p)}</span>
            <span className="shrink-0 whitespace-nowrap rounded-lg bg-muted px-2 py-1 font-mono text-xs text-muted-foreground">{postKey(p).split("-").map(value => value.slice(0, -3)).join(" / ")}</span>
          </button>
        ))}
      </div>
    </>
  )
}
