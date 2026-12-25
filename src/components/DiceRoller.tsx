"use client"

import { Dices, ChevronLeft, ChevronRight, ArrowRight, Loader2, MapPin } from "lucide-react"
import { useGameStore } from "@/stores/game-store"
import { useDeckStore } from "@/stores/deck-store"
import { trpc } from "@/lib/trpc/client"
import { obstructionType } from "@/lib/card-decks"
import { shortRouteReason } from "@/lib/race"
import { pluraliseWithCount } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DiceDisplay } from "@/components/ui/dice"
import MovementOverlay from "./MovementOverlay"
import CardDrawDialog from "./CardDrawDialog"
import RouteGuide from "./RouteGuide"
import PlayerTokens from "./PlayerTokens"
import TokenCollectedDialog from "./TokenCollectedDialog"

export default function DiceRoller() {
  const turn = useGameStore(s => s.currentPlayerName)
  const me = useGameStore(s => s.localPlayerName)
  const dice = useGameStore(s => s.diceValues)
  const race = useGameStore(s => s.race)
  const index = useGameStore(s => s.previewPathIndex)
  const cycle = useGameStore(s => s.cyclePreviewPath)
  const missed = useDeckStore(s => s.missedTurns[turn ?? ""] ?? 0)
  const moving = useGameStore(s => s.players.find(p => p.completedRoute && p.name !== s.localPlayerName)?.name ?? null)
  const watched = useGameStore(s => s.players.find(p => p.name === (moving && s.race?.recap && !s.diceValues ? moving : s.currentPlayerName)) ?? null)
  const result = useGameStore(s => s.turnResult)
  const setTurnResult = useGameStore(s => s.setTurnResult)
  const utils = trpc.useUtils()
  const play = trpc.game.play.useMutation({
    onSuccess: async (data, input) => {
      if (input.action.kind === "roll") await new Promise(resolve => setTimeout(resolve, 420))
      if (input.sessionId === useGameStore.getState().sessionId && !data.winner) setTurnResult(data.collected, data.cards)
    },
    onSettled: () => utils.game.state.invalidate(),
  })
  if (!race) return <MovementOverlay status="Older session" detail={null} onCycle={null}><div className="turn-hint">Leave via the game menu to start a new game.</div></MovementOverlay>
  const myTurn = turn === me
  const rolling = play.isPending && play.variables?.action.kind === "roll"
  const count = race.blocks.length || race.rides.length || race.routes.length
  const block = race.blocks[index]
  const ride = race.rides[index]
  const route = race.routes[index]
  const action = !dice ? "roll" : block ? "block" : ride ? "ride" : "move"
  const label = !dice ? missed ? "Miss turn" : "Roll dice" : block ? dice[0] < 5 ? "Place" : "Remove" : ride ? "Ride" : !route ? "Pass" : "Drive"
  const description = block ? obstructionType(block.color).label + " block" : ride ? "Free ride" : "Route"
  const recap = !dice && race.recap && race.recap.player !== me ? race.recap : null
  const continuing = race.drive?.revision === race.revision && race.drive.player === turn && !!dice && !!route
  const rollingTotal = dice ? race.bonus.reduce((sum, value) => sum + value, dice[0] + dice[1]) : 0
  const status = moving && recap ? moving + " is driving" : !myTurn ? turn + "’s turn" : !dice ? "Your turn" : count ? description + " " + (index + 1) + "/" + count : "Road blocked"
  const execute = (choice: number) => {
    const { playerId, sessionId } = useGameStore.getState()
    if (!playerId || !sessionId || !myTurn || play.isPending) return
    play.mutate({ playerId, sessionId, revision: race.revision, action: action === "roll" ? { kind: action } : { kind: action, index: choice } })
  }
  const detail = dice && !block && !ride ? (race.bonus.length ? "+" + race.bonus.join(" + ") + " = " : "") + (route && route.length < race.remaining ? route.length + " of " : "") + pluraliseWithCount(race.remaining, "square") : null
  const shortfall = dice && myTurn && !block && !ride ? shortRouteReason(race, index) : null
  const browse = myTurn && count > 1 && !play.isPending ? cycle : null
  return (
    <>
      <MovementOverlay key={turn} status={status} detail={detail} onCycle={browse}>
        {watched && <div className="turn-tokens"><PlayerTokens player={watched} /></div>}
        {recap && (
          <div aria-live="polite" className="turn-recap">
            {moving && race.drive?.roll ? moving + (race.drive.previousSquares ? " is continuing inland for " : " rolled " + race.drive.roll.join(" + ") + " and is moving ") + pluraliseWithCount(race.drive.path.length, "square") + "." : (
              <button type="button" className="flex w-full items-center gap-3 text-left" title={"Find " + recap.player + " on the map"}
                onClick={() => useGameStore.getState().setPlayerZoomRequest(recap.player)}>
                <span className="flex-1">{recap.message}</span>
                <MapPin className="shrink-0 text-primary" size={17} aria-label={"Find " + recap.player} />
              </button>
            )}
          </div>
        )}
        {((myTurn && !(moving && recap)) || dice || rolling) && (
          <div className="turn-controls">
            {(dice || rolling) && (
              <div className="turn-dice" aria-label={dice?.join(" and ") ?? "Rolling"}>
                <DiceDisplay dice1={dice?.[0] ?? 5} dice2={dice?.[1] ?? 3} isRolling={rolling} />
              </div>
            )}
            {!myTurn && dice && (
              <div className="text-sm font-medium" aria-live="polite">
                <strong className="block">{turn}{continuing ? " continues inland" : " rolled " + rollingTotal}</strong>
                <span className="text-xs text-muted-foreground">{block ? "Choosing a roadblock" : ride ? "Choosing a stop" : route ? count > 1 ? "Considering route " + (index + 1) + " of " + count : "Planning a drive" : "Road blocked"}</span>
              </div>
            )}
            {myTurn && count > 1 && (
              <div className="flex items-center rounded-xl bg-primary/8 text-primary" title="Scroll or use the arrow keys to compare options">
                <Button variant="ghost" size="icon" disabled={!browse} aria-label="Previous option" onClick={() => cycle(-1)}><ChevronLeft size={20} /></Button>
                <Button variant="ghost" size="icon" disabled={!browse} aria-label="Next option" onClick={() => cycle(1)}><ChevronRight size={20} /></Button>
              </div>
            )}
            {myTurn && (
              <Button disabled={play.isPending} onClick={() => execute(index)} className="h-11 flex-1 gap-2 rounded-xl px-3">
                {play.isPending ? <Loader2 size={17} className="animate-spin" /> : dice ? <ArrowRight size={17} /> : <Dices size={18} />}
                {label}
              </Button>
            )}
          </div>
        )}
        {dice && route && !block && !ride && <RouteGuide watching={!myTurn} />}
        {block && myTurn && (
          <div className="turn-hint">
            <span>{label} a {block.color} block {obstructionType(block.color).placement}.</span>
            <Button variant="ghost" size="sm" disabled={play.isPending} onClick={() => execute(-1)}>Skip</Button>
          </div>
        )}
        {shortfall && <div className="turn-hint" aria-live="polite">{shortfall}</div>}
        {race.drawn && myTurn && <div className="turn-hint">{race.drawn.title} · Choose a highlighted stop</div>}
      </MovementOverlay>
      {result?.collected.length ? (
        <TokenCollectedDialog posts={result.collected} onClose={() => setTurnResult([], result.cards)} />
      ) : result?.cards[0] ? (
        <CardDrawDialog card={result.cards[0]} outcome={result.cards[0].deck === "edge" && race.remaining ? "Continue inland for " + pluraliseWithCount(race.remaining, "square") + "." : null}
          onClose={() => setTurnResult([], result.cards.slice(1))} />
      ) : null}
    </>
  )
}
