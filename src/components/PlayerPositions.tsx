"use client"

import Image from "next/image"
import { useGameStore, useCurrentPlayer } from "@/stores/game-store"
import { carImageForStyle } from "@/stores/car-store"
import { cn } from "@/lib/cn"
import { useShallow } from "zustand/react/shallow"

import PlayerTokens from "./PlayerTokens"

export default function PlayerPositions() {
  const {
    players,
    localPlayerName,
    setPlayerZoomRequest,
  } = useGameStore(useShallow((s) => ({ players: s.players, localPlayerName: s.localPlayerName, setPlayerZoomRequest: s.setPlayerZoomRequest })))
  const currentPlayer = useCurrentPlayer()

  function handlePlayerClick(playerName: string) {
    setPlayerZoomRequest(playerName)
  }

  if (players.length === 0) {
    return null
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-xs text-muted-foreground">
        Tap a player to find them on the map
      </span>
      {players.map((player) => {
        const isCurrentPlayer = currentPlayer?.name === player.name
        const isLocalPlayer = localPlayerName === player.name
        const isBot = player.name.startsWith("Bot ")

        return (
          <button
            key={player.name}
            className={cn(
              "flex w-full flex-col gap-3 rounded-2xl px-4 py-3 text-left text-sm transition-all",
              "border bg-card hover:bg-muted/50",
              isCurrentPlayer && "ring-2 ring-primary ring-offset-1 ring-offset-background bg-primary/5"
            )}
            onClick={() => handlePlayerClick(player.name)}
          >
            <span className="flex w-full items-center gap-2">
              <Image
                width={32}
                height={20}
                src={carImageForStyle(player.iconType)}
                alt="car"
                className="h-5 w-8 object-contain"
              />
              <span className={cn(
                "font-medium",
                isCurrentPlayer && "text-primary"
              )}>
                {player.name}
              </span>
              {isBot && (
                <span className="text-[10px] bg-muted-foreground/20 text-muted-foreground px-1.5 py-0.5 rounded-full">
                  Bot
                </span>
              )}
              {isLocalPlayer && !isCurrentPlayer && (
                <span className="text-[10px] bg-muted-foreground/20 text-muted-foreground px-1.5 py-0.5 rounded-full">
                  You
                </span>
              )}
              {isCurrentPlayer && (
                <span className="text-[10px] bg-primary text-primary-foreground px-1.5 py-0.5 rounded-full">
                  {isLocalPlayer ? "Your Turn" : "Turn"}
                </span>
              )}
            </span>
            <span className="w-full"><PlayerTokens player={player} labelled /></span>
          </button>
        )
      })}
    </div>
  )
}
