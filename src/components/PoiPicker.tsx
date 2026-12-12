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
  const taken = new Set(selected?.map(postKey))
  const available = choices?.filter(p => p.category === category && !taken.has(postKey(p))) ?? []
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
    <div className="flex items-center gap-3">
      <span dangerouslySetInnerHTML={{ __html: colouredSvg(icons[category], POI_COLOURS[category], 30) }} />
      <div aria-live="polite">
        <div className="text-xs text-muted-foreground">{mine ? "Choose a square" : (picker ?? "Another player") + " is choosing"}</div>
        <strong className="text-sm">{POST_NAMES[category]} · {count + 1} of 5</strong>
      </div>
    </div>
  )
  if (variant === "strip") return (
    <div className="turn-controls">
      {heading}
      <Button className="h-11" onClick={onSelect}><List size={18} />Places</Button>
    </div>
  )
  return (
    <>
      {heading}
      {error && <p className="text-sm text-destructive">{error.message}</p>}
      <div className="max-h-[40dvh] divide-y overflow-auto">
        {available.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")).map(p => (
          <button key={p.osmId} disabled={!mine || isPending} onClick={() => pick(p)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg p-2 text-left text-sm font-semibold enabled:hover:bg-muted">
            {p.name ?? POST_NAMES[category]}
            <span className="font-mono text-xs text-muted-foreground">{postKey(p).split("-").map(value => value.slice(0, -3)).join(" / ")}</span>
          </button>
        ))}
      </div>
    </>
  )
}
