"use client"

import { useGameStore } from "@/stores/game-store"
import { formatLatLong } from "@/lib/utils"
import { useShallow } from "zustand/react/shallow"

export default function MapPositions() {
  const { mapZoom, mapCentre } = useGameStore(useShallow((s) => ({ mapZoom: s.mapZoom, mapCentre: s.mapCentre })))

  return (
    <div className="rounded-xl bg-muted p-3 text-xs font-mono text-muted-foreground">
      <span className="text-muted-foreground">z{mapZoom || 0}</span>
      <span className="text-muted-foreground mx-1">|</span>
      <span>{mapCentre ? formatLatLong(mapCentre) : "—"}</span>
    </div>
  )
}
