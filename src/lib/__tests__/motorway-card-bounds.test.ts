import { describe, it, expect, beforeAll, vi } from "vitest";
import proj4 from "proj4";
import { loadRoadData } from "@/lib/road-data";
import { resolveMotorwayCard } from "@/lib/card-resolution";
import { type MotorwayCard } from "@/lib/card-decks";
import { type GameBounds } from "@/lib/area-size";

const BNG = "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs";

function latLng(e: number, n: number): { lat: number; lng: number } {
  const [lng, lat] = proj4(BNG, "EPSG:4326", [e, n]);
  return { lat, lng };
}

const junctions = [
  { id: 1, ...latLng(500500, 204500) },
  { id: 2, ...latLng(500500, 212500) },
  { id: 3, ...latLng(500500, 220500) },
];

const road = {
  id: "a-road",
  type: "A",
  highway: "primary",
  ref: "A1",
  coordinates: [latLng(500100, 200500), latLng(503900, 200500)].map(({ lat, lng }) => [lat, lng]),
};

const corners = [latLng(490000, 190000), latLng(510000, 190000), latLng(510000, 215000), latLng(490000, 215000)];

const gameBounds: GameBounds = {
  south: Math.min(...corners.map((c) => c.lat)),
  north: Math.max(...corners.map((c) => c.lat)),
  west: Math.min(...corners.map((c) => c.lng)),
  east: Math.max(...corners.map((c) => c.lng)),
  corners: corners as GameBounds["corners"],
};

const card = (ordinal: MotorwayCard["ordinal"]): MotorwayCard => ({
  id: "test",
  deck: "motorway",
  title: "test",
  compass: "N",
  ordinal,
  infrastructure: "motorway junction",
});

describe("motorway card destinations", () => {
  beforeAll(async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ roads: [road], motorways: [], motorwayJunctions: junctions, railwayStations: [] }),
    }));
    const { lat, lng } = latLng(500000, 200000);
    await loadRoadData(lat, lng, 30);
  });

  it("only picks junctions inside the game area", () => {
    expect(resolveMotorwayCard(card("1st"), "500000-200000", gameBounds)).toBe("500000-204000");
    expect(resolveMotorwayCard(card("2nd"), "500000-200000", gameBounds)).toBe("500000-212000");
    expect(resolveMotorwayCard(card("3rd"), "500000-200000", gameBounds)).toBe("500000-212000");
  });

  it("returns nothing when every junction lies outside the game area", () => {
    expect(resolveMotorwayCard(card("1st"), "500000-213000", gameBounds)).toBeNull();
  });
});
