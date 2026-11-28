import { NextResponse } from "next/server";
import { log } from "@/lib/utils";
import { osRoadData, osRoadsAvailable } from "@/server/os-roads";

const MAX_SPAN_DEGREES = 1.2;

function parseBound(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const south = parseBound(params.get("south"));
  const west = parseBound(params.get("west"));
  const north = parseBound(params.get("north"));
  const east = parseBound(params.get("east"));

  if (south === null || west === null || north === null || east === null || south >= north || west >= east) {
    return NextResponse.json({ error: "south, west, north and east are required" }, { status: 400 });
  }
  if (north - south > MAX_SPAN_DEGREES || east - west > MAX_SPAN_DEGREES) {
    return NextResponse.json({ error: "Area too large" }, { status: 400 });
  }
  if (!osRoadsAvailable()) {
    return NextResponse.json({ error: "Road data source not configured" }, { status: 503 });
  }

  try {
    const data = await osRoadData({ south, west, north, east });
    return NextResponse.json(data, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (error) {
    log.error("Road data request failed:", error);
    return NextResponse.json({ error: "Road data source unavailable" }, { status: 502 });
  }
}
