"use client"

import { Signpost, TrainTrack, Shuffle } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { type GameCard, type DeckType } from "@/lib/card-decks"
import { cn } from "@/lib/cn"

export const DECK_CONFIG: Record<DeckType, {
  label: string
  icon: React.ReactNode
  headerGradient: string
  bgGradient: string
  borderColor: string
  textColor: string
  badgeColor: string
}> = {
  edge: {
    label: "Edge Deck",
    icon: <Signpost className="h-4 w-4" />,
    headerGradient: "from-os-orange to-orange-900",
    bgGradient: "from-orange-50 to-amber-50 dark:from-orange-950/40 dark:to-amber-950/40",
    borderColor: "border-orange-300 dark:border-orange-700",
    textColor: "text-orange-900 dark:text-orange-100",
    badgeColor: "bg-orange-600",
  },
  motorway: {
    label: "Motorway Deck",
    icon: <TrainTrack className="h-4 w-4" />,
    headerGradient: "from-os-purple to-os-blue",
    bgGradient: "from-indigo-50 to-blue-50 dark:from-indigo-950/40 dark:to-blue-950/40",
    borderColor: "border-indigo-300 dark:border-indigo-700",
    textColor: "text-indigo-900 dark:text-indigo-100",
    badgeColor: "bg-indigo-600",
  },
  chance: {
    label: "Chance Deck",
    icon: <Shuffle className="h-4 w-4" />,
    headerGradient: "from-os-pink to-rose-900",
    bgGradient: "from-red-50 to-rose-50 dark:from-red-950/40 dark:to-rose-950/40",
    borderColor: "border-red-300 dark:border-red-700",
    textColor: "text-red-900 dark:text-red-100",
    badgeColor: "bg-red-600",
  },
}

export default function CardDrawDialog({ card, outcome, onClose }: { card: GameCard; outcome: string | null; onClose: () => void }) {
  const config = DECK_CONFIG[card.deck]
  const effect = card.deck === "chance" ? card.body : outcome ?? "Your car has moved to the new road."
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="w-[92vw] max-w-sm gap-0 overflow-hidden rounded-2xl border-0 bg-card p-0 [&>button]:text-white">
        <div className={cn("flex items-center gap-2 bg-linear-to-br px-5 py-4 text-xs font-bold tracking-widest text-white uppercase", config.headerGradient)}>
          {config.icon} {config.label}
        </div>
        <DialogHeader className="gap-3 p-6">
          <DialogTitle className="text-2xl leading-tight font-black">{card.title}</DialogTitle>
          <DialogDescription className="text-base text-foreground">{effect}</DialogDescription>
        </DialogHeader>
        <Button className="mx-6 mb-6 h-11" onClick={onClose}>Continue</Button>
      </DialogContent>
    </Dialog>
  )
}
