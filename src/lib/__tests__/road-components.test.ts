import { describe, it, expect, beforeAll, vi } from "vitest";
import proj4 from "proj4";
import {
  loadRoadData,
  pathFollowsRoad,
  pathsAtExactSteps,
  shortestPath,
  roadPathThroughGrids,
  latLngToGridKey,
  nearestRoadPosition,
  gridKeyToLatLng,
} from "@/lib/road-data";

const BNG = "+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs";

function latLng(e: number, n: number): [number, number] {
  const [lng, lat] = proj4(BNG, "EPSG:4326", [e, n]);
  return [lat, lng];
}

function road(id: string, points: [number, number][]) {
  return { id, type: "A", highway: "primary", ref: "A1", coordinates: points.map(([e, n]) => latLng(e, n)) };
}

const roads = [
  road("parallel-a", [[500100, 200500], [503900, 200500]]),
  road("parallel-b", [[500100, 201500], [503900, 201500]]),
  road("u-shape", [[510500, 205500], [510500, 204500], [511500, 204500], [511500, 205500]]),
];

function pointsStayInside(points: [number, number][], allowed: Set<string>): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    for (let t = 0; t <= 20; t++) {
      const lat = points[i][0] + (points[i + 1][0] - points[i][0]) * t / 20;
      const lng = points[i][1] + (points[i + 1][1] - points[i][1]) * t / 20;
      if (!allowed.has(latLngToGridKey(lat, lng))) return false;
    }
  }
  return true;
}

describe("road components", () => {
  beforeAll(async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ roads, motorways: [], motorwayJunctions: [], railwayStations: [] }),
    }));
    const [lat, lng] = latLng(505000, 202500);
    await loadRoadData(lat, lng, 15);
  });

  it("does not join parallel roads that have no link between them", () => {
    expect(pathFollowsRoad("500000-200000", ["500000-201000"])).toBe(false);
    expect(pathFollowsRoad("500000-200000", ["501000-200000"])).toBe(true);
    const oneStep = pathsAtExactSteps("500000-200000", 1).map((p) => p[0]);
    expect(oneStep).not.toContain("500000-201000");
    expect(oneStep).toContain("501000-200000");
  });

  it("follows a U-shaped road round the bend instead of jumping across", () => {
    const start = "510000-205000";
    const target = "511000-205000";
    expect(pathFollowsRoad(start, [target])).toBe(false);
    const path = shortestPath(start, target, 5);
    expect(path).toEqual(["510000-204000", "511000-204000", target]);
    const [lat, lng] = gridKeyToLatLng(start);
    const startPos = nearestRoadPosition(lat, lng) ?? [lat, lng];
    const points = roadPathThroughGrids(startPos, path!);
    expect(pointsStayInside(points, new Set([start, ...path!]))).toBe(true);
  });

  it("starts the route line in the turn's start square when the player marker is elsewhere", () => {
    const start = "501000-200000";
    const path = ["502000-200000", "503000-200000"];
    const markerElsewhere = gridKeyToLatLng("500000-201000");
    const points = roadPathThroughGrids(markerElsewhere, path, start);
    expect(latLngToGridKey(points[0][0], points[0][1])).toBe(start);
    expect(pointsStayInside(points, new Set([start, ...path]))).toBe(true);
  });
});
