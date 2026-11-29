"use client";

import { useEffect, useMemo, useState } from "react";
import { Polyline } from "react-leaflet";
import { useGameStore, Player } from "@/stores/game-store";
import { roadPathThroughGrids, latLngToGridKey } from "@/lib/road-data";
import { colours, log } from "@/lib/utils";
import type { LatLngTuple } from "leaflet";

interface PlayerMoveRouteProps {
  player: Player;
}

export default function PlayerMoveRoute({ player }: PlayerMoveRouteProps) {
  const route = player.completedRoute && player.completedRoute.length >= 2 ? player.completedRoute : null;
  const [shownRoute, setShownRoute] = useState(route);
  if (route && route !== shownRoute) {
    setShownRoute(route);
  }

  const positions = useMemo<LatLngTuple[]>(() => {
    if (!shownRoute) return [];
    const startPos: [number, number] = shownRoute[0];
    const gridKeys = shownRoute.slice(1).map(([lat, lng]) => latLngToGridKey(lat, lng));
    const fullPath = roadPathThroughGrids(startPos, gridKeys).map(([lat, lng]) => [lat, lng] as LatLngTuple);
    log.debug("PlayerMoveRoute: showing", fullPath.length, "road points for player:", player.name);
    return fullPath;
  }, [shownRoute, player.name]);

  useEffect(() => {
    if (route || !shownRoute) return;
    const timer = setTimeout(() => setShownRoute(null), 4000);
    return () => clearTimeout(timer);
  }, [route, shownRoute]);

  return (
    <Polyline
      color={colours.osMapsPurple}
      opacity={0.8}
      weight={10}
      positions={positions}
    />
  );
}
