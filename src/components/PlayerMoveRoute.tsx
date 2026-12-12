"use client"

import { useMemo } from "react"
import { CircleMarker, Polyline } from "react-leaflet"
import { type Player, useGameStore } from "@/stores/game-store"
import { driveCoordinates } from "@/lib/road-data"
import { colours } from "@/lib/utils"

export default function PlayerMoveRoute({ player, destination }: { player: Player; destination: [number, number] }) {
  const recent = useGameStore(s => {
    const drive = s.race?.drive
    if (!drive || drive.player !== player.name || drive.player === s.localPlayerName || s.diceValues) return null
    return drive.revision === s.race?.revision ? drive : null
  })
  const lastRoute = useMemo(() => recent ? driveCoordinates(recent.start, recent.path) : null, [recent])
  const route = player.completedRoute ?? lastRoute
  if (!route?.length) return null
  return (
    <>
      <Polyline color="white" opacity={0.85} weight={8} interactive={false} positions={route} />
      <Polyline color={colours.osMapsPurple} weight={4} interactive={false} positions={route} />
      <CircleMarker center={route[0]} radius={5} color="white" fillColor={colours.osMapsPurple} fillOpacity={1} interactive={false} />
      <CircleMarker center={destination} radius={13} color={colours.osMapsPink} weight={4} fillColor="white" fillOpacity={0.75} interactive={false} />
    </>
  )
}
