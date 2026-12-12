import { startCase, camelCase } from "es-toolkit/compat";

export function asTitle(str: string): string {
  return startCase(camelCase(str));
}

export function pluraliseWithCount(count: number, singularText: string, pluralText?: string): string {
  return `${count} ${pluralise(count, singularText, pluralText)}`;
}

export function pluralise(count: number, singularText: string, pluralText?: string): string {
  return count === 1 ? singularText : pluralText || (singularText + "s");
}

export function formatLatLong(latLong: number[] | { lat: number; lng: number } | null): string {
  if (!latLong) return "";

  let lat: number, lng: number;
  if (Array.isArray(latLong)) {
    [lat, lng] = latLong;
  } else {
    lat = latLong.lat;
    lng = latLong.lng;
  }

  if (typeof lat !== "number" || typeof lng !== "number") return "";

  return `lat: ${lat.toFixed(5)}, long: ${lng.toFixed(5)}`;
}

export const colours = {
  blueCar: "rgb(34 93 173)",
  greyCar: "rgb(204 205 207)",
  redCar: "rgb(238 25 29)",
  osMapsPurple: "#443d8d",
  osOrange: "#ff5f00",
  osMapsPink: "#c40751",
  immediateMove: "#4CAF50",
  reachableMove: "#81C784",
  exactEndpoint: "#00FF64",
  playerStart: "#2196F3",
  remotePreview: "#ff5f00",
};

export function timeAgo(date: Date | string): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000)
  if (seconds < 60) return "just now"
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

const isDev = process.env.NODE_ENV === "development";

export const log = {
  debug: (...args: unknown[]) => {
    if (isDev) console.debug("[DEBUG]", ...args);
  },
  info: (...args: unknown[]) => {
    if (isDev) console.info("[INFO]", ...args);
  },
  warn: (...args: unknown[]) => {
    console.warn("[WARN]", ...args);
  },
  error: (...args: unknown[]) => {
    console.error("[ERROR]", ...args);
  },
};

export function outdoorTiles(key: string) {
  return "https://api.os.uk/maps/raster/v1/zxy/Outdoor_3857/{z}/{x}/{y}.png?key=" + key
}
