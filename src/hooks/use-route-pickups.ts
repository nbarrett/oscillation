import { useMemo } from "react"
import { useGameStore, useCurrentPlayer } from "@/stores/game-store"
import { routePickups } from "@/lib/route-pickups"
import { type Post } from "@/lib/race"

export function useRoutePickups() {
  const race = useGameStore(s => s.race)
  const posts = useGameStore(s => s.selectedPois)
  const stock = useGameStore(s => s.tokenInventory)
  const held = useCurrentPlayer()?.visitedPois
  return useMemo(
    () => race ? routePickups(race, { posts: (posts ?? []) as Post[], held: held ?? [], stock }) : [],
    [race, posts, held, stock]
  )
}
