import type { AreaSize } from "@/lib/area-size"

export const STARTING_BOARDS = [
  { id: "cambridge", name: "Cambridge", lat: 52.17487, lng: 0.1283, areaSize: "tutorial" },
  { id: "oxford", name: "Oxford", lat: 51.761, lng: -1.242, areaSize: "small" },
  { id: "canterbury", name: "Canterbury", lat: 51.28, lng: 1.08, areaSize: "small" },
  { id: "grantchester", name: "Grantchester", lat: 52.18, lng: 0.094, areaSize: "standard" },
] satisfies { id: string; name: string; lat: number; lng: number; areaSize: AreaSize }[]
