import { latLngToGridKey } from "@/lib/road-data"
import type { PoiItem } from "@/stores/poi-types"

export interface PoiVisit {
  id: string;
  category: string;
  name: string | null;
}

type SelectedPoiInput = {
  category: string
  osmId: number
  name?: string | null
  lat?: number
  lng?: number
}

const STORE_BY_CATEGORY: Record<string, number> = {
  pub: 0,
  spire: 1,
  tower: 2,
  phone: 3,
  school: 4,
}

export function detectPoiVisits(
  destinationGridKey: string,
  pubs: PoiItem[],
  spires: PoiItem[],
  towers: PoiItem[],
  phones: PoiItem[],
  schools: PoiItem[],
  selectedPois: SelectedPoiInput[] | null,
  movementPath?: string[],
): PoiVisit[] {
  if (!selectedPois || selectedPois.length === 0) return []

  const stores = [pubs, spires, towers, phones, schools]
  const pathKeys = new Set<string>([destinationGridKey, ...(movementPath ?? [])])
  const visits: PoiVisit[] = []
  const visitedIds = new Set<string>()

  for (const selected of selectedPois) {
    const poiId = `${selected.category}:${selected.osmId}`
    if (visitedIds.has(poiId)) continue

    let lat = selected.lat
    let lng = selected.lng
    let name = selected.name ?? null
    if (lat == null || lng == null) {
      const storeIdx = STORE_BY_CATEGORY[selected.category]
      const match = storeIdx == null ? null : stores[storeIdx].find((item) => item.id === selected.osmId)
      if (!match) continue
      lat = match.lat
      lng = match.lng
      name = match.name
    }

    const poiGrid = latLngToGridKey(lat, lng)
    if (!pathKeys.has(poiGrid)) continue

    visits.push({ id: poiId, category: selected.category, name })
    visitedIds.add(poiId)
  }

  return visits
}
