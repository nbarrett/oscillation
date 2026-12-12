export type PoiCategory = "pub" | "spire" | "tower" | "phone" | "school";

export const POI_CATEGORIES: PoiCategory[] = ["tower", "spire", "phone", "school", "pub"];

export const MIN_POIS_PER_CATEGORY = 1;

export const CATEGORY_TO_COLOUR: Record<PoiCategory, string> = {
  tower: "pink",
  spire: "black",
  phone: "yellow",
  school: "green",
  pub: "blue",
}

export const POST_NAMES: Record<PoiCategory, string> = {
  tower: "Church tower",
  spire: "Church spire",
  phone: "Phone box",
  school: "School",
  pub: "Pub",
}

export const POI_CATEGORY_LABELS: Record<PoiCategory, string> = {
  pub: "Pubs",
  spire: "Spires",
  tower: "Towers",
  phone: "Phones",
  school: "Schools",
};

export interface PoiValidationResult {
  valid: boolean;
  counts: Record<PoiCategory, number>;
  missing: PoiCategory[];
  insufficient: PoiCategory[];
  hasMotorway: boolean;
  hasRailway: boolean;
  onABRoad: boolean;
  error?: string;
  errorDetails?: string;
}

const verifiedChurches = new Map<number, "spire" | "tower">([
  [26344507, "tower"], [150907265, "tower"], [33167535, "spire"], [118943795, "spire"],
  [123090965, "tower"], [304699783, "tower"], [60903337, "spire"], [118651636, "spire"],
  [28021345, "tower"], [191475362, "tower"], [530024035, "spire"],
])

export function classifyChurch(tags: Record<string, string>, elementId: number): "spire" | "tower" | null {
  const type = tags["tower:type"]
  if (type === "spire" || type === "steeple" || tags["roof:shape"] === "spire") return "spire"
  if (type === "tower" || type === "bell_tower") return "tower"
  return verifiedChurches.get(elementId) ?? null
}
