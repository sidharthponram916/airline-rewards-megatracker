import type { Coordinates } from "@/types";

/** Normalises a bearing into [0, 360). */
export function normalizeBearing(deg: number): number {
  const b = deg % 360;
  return b < 0 ? b + 360 : b === 0 ? 0 : b;
}

/** Normalises a longitude into [-180, 180). Handles international date line crossings. */
export function normalizeLongitude(lon: number): number {
  const l = (((lon + 180) % 360) + 360) % 360 - 180;
  return Object.is(l, -0) ? 0 : l;
}

/** Clamps latitude into [-90, 90]. */
export function clampLatitude(lat: number): number {
  return Math.max(-90, Math.min(90, lat));
}

export function normalizeCoordinates(c: Coordinates): Coordinates {
  return { lat: clampLatitude(c.lat), lon: normalizeLongitude(c.lon) };
}
