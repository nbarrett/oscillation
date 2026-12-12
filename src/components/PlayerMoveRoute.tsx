"use client"

import { Polyline } from "react-leaflet"
import { type Player } from "@/stores/game-store"
import { colours } from "@/lib/utils"

export default function PlayerMoveRoute({ player }: { player: Player }) {
  if (!player.completedRoute) return null
  return <Polyline color={colours.osMapsPurple} opacity={0.8} weight={4} interactive={false} positions={player.completedRoute} />
}
