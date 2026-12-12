"use client"

import { useMemo } from "react"
import { Shuffle } from "lucide-react"
import { DECK_CONFIG } from "./CardDrawDialog"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { EDGE_DECK, MOTORWAY_DECK, CHANCE_DECK, type GameCard, type DeckType } from "@/lib/card-decks"
import { trpc } from "@/lib/trpc/client"
import { cn } from "@/lib/cn"

interface CardBrowserProps {
  open: boolean
  onClose: () => void
  sessionId: string
}

interface DrawRecord {
  cardId: string
  playerName: string
  drawnAt: string
}

const CARD_TILTS = [-2, 1, -1, 2, 0, -2, 1, 0, -1, 2, 1, -2]

function GameCardTile({ card, draws }: { card: GameCard; draws: DrawRecord[] }) {
  const config = DECK_CONFIG[card.deck]
  const tilt = CARD_TILTS[card.id.length % CARD_TILTS.length]
  const isDrawn = draws.length > 0
  const latestDraw = draws[draws.length - 1]

  return (
    <div
      className="relative shrink-0"
      style={{
        transform: `rotate(${tilt}deg)`,
        transformOrigin: "center bottom",
      }}
    >
      <div
        className={cn(
          "relative w-32 rounded-lg border overflow-hidden select-none",
          "transition-all duration-200 hover:scale-105 hover:rotate-0",
          config.borderColor,
          isDrawn && "opacity-70",
        )}
        style={{
          boxShadow: isDrawn
            ? "0 4px 12px rgba(0,0,0,0.15), 0 1px 4px rgba(0,0,0,0.1)"
            : "0 8px 24px rgba(0,0,0,0.25), 0 3px 8px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.2)",
        }}
      >
        <div
          className={cn(
            "px-2 py-1.5 flex items-center gap-1.5",
            `bg-linear-to-br ${config.headerGradient}`,
          )}
          style={{
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.15), inset 0 -1px 0 rgba(0,0,0,0.2)",
          }}
        >
          <span className="text-white/90">{config.icon}</span>
          <span className="text-white text-[9px] font-bold uppercase tracking-wider truncate">
            {config.label}
          </span>
        </div>

        <div
          className={cn(
            "px-2 py-2 min-h-[80px] flex flex-col gap-1",
            `bg-linear-to-br ${config.bgGradient}`,
          )}
        >
          <p className={cn("text-xs font-semibold leading-tight", config.textColor)}>
            {card.title}
          </p>
          {card.deck === "chance" && <p className="text-[11px] text-muted-foreground leading-tight">{card.body}</p>}
        </div>

        {isDrawn && (
          <div
            className={cn(
              "absolute inset-0 flex items-end justify-start p-1.5",
            )}
          >
            <div className={cn(
              "px-1.5 py-0.5 rounded text-white text-[8px] font-bold leading-none",
              config.badgeColor,
            )}>
              {draws.length > 1 ? `×${draws.length} ` : ""}{latestDraw?.playerName}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function DeckSection({ deck, deckType, drawsByCard }: {
  deck: GameCard[]
  deckType: DeckType
  drawsByCard: Map<string, DrawRecord[]>
}) {
  const config = DECK_CONFIG[deckType]
  const drawnCount = deck.filter(c => (drawsByCard.get(c.id)?.length ?? 0) > 0).length

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className={cn("flex items-center gap-1.5 font-semibold text-sm", config.textColor)}>
          {config.icon}
          {config.label}
        </span>
        <span className="text-xs text-muted-foreground">
          {deck.length} cards · {drawnCount} drawn
        </span>
      </div>
      <div className="flex flex-wrap gap-3 pb-2">
        {deck.map(card => (
          <GameCardTile
            key={card.id}
            card={card}
            draws={drawsByCard.get(card.id) ?? []}
          />
        ))}
      </div>
    </div>
  )
}

export default function CardBrowser({ open, onClose, sessionId }: CardBrowserProps) {
  const { data: drawHistory = [] } = trpc.game.deckDrawHistory.useQuery(
    { sessionId },
    { enabled: open, refetchInterval: open ? 5000 : false },
  )

  const drawsByCard = useMemo(() => {
    const map = new Map<string, DrawRecord[]>()
    for (const draw of drawHistory) {
      const existing = map.get(draw.cardId) ?? []
      existing.push(draw)
      map.set(draw.cardId, existing)
    }
    return map
  }, [drawHistory])

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-5xl w-[96vw] max-h-[85dvh] flex flex-col rounded-2xl p-0">
        <DialogHeader className="px-6 pt-5 pb-3 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Shuffle className="h-5 w-5 text-primary" />
            Card Decks
          </DialogTitle>
          <DialogDescription>
            {drawHistory.length} card{drawHistory.length !== 1 ? "s" : ""} drawn this game
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 space-y-6">
          <DeckSection
            deck={EDGE_DECK}
            deckType="edge"
            drawsByCard={drawsByCard}
          />
          <DeckSection
            deck={CHANCE_DECK}
            deckType="chance"
            drawsByCard={drawsByCard}
          />
          <DeckSection
            deck={MOTORWAY_DECK}
            deckType="motorway"
            drawsByCard={drawsByCard}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
