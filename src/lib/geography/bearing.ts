import type { CompassPoint, Coordinates, DirectionPrecision } from "@/types";
import { toDegrees, toRadians } from "./constants";
import { normalizeBearing } from "./normalize";

/** Initial great-circle bearing (forward azimuth) from a to b, in degrees [0, 360). */
export function initialBearing(a: Coordinates, b: Coordinates): number {
  const φ1 = toRadians(a.lat);
  const φ2 = toRadians(b.lat);
  const Δλ = toRadians(b.lon - a.lon);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return normalizeBearing(toDegrees(Math.atan2(y, x)));
}

/** Smallest absolute angle between two bearings, in degrees [0, 180]. */
export function angularDifference(a: number, b: number): number {
  const d = Math.abs(normalizeBearing(a) - normalizeBearing(b));
  return d > 180 ? 360 - d : d;
}

export const COMPASS_POINTS: readonly CompassPoint[] = [
  "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW",
];

const NAMES: Record<CompassPoint, string> = {
  N: "North", NNE: "North-northeast", NE: "Northeast", ENE: "East-northeast",
  E: "East", ESE: "East-southeast", SE: "Southeast", SSE: "South-southeast",
  S: "South", SSW: "South-southwest", SW: "Southwest", WSW: "West-southwest",
  W: "West", WNW: "West-northwest", NW: "Northwest", NNW: "North-northwest",
};

export function compassPointToBearing(point: CompassPoint): number {
  return COMPASS_POINTS.indexOf(point) * 22.5;
}

export function compassPointName(point: CompassPoint): string {
  return NAMES[point];
}

/** Compass points available at a given precision (4 = cardinal, 8, or 16 points). */
export function compassPointsFor(precision: DirectionPrecision): CompassPoint[] {
  const step = 16 / precision;
  return COMPASS_POINTS.filter((_, i) => i % step === 0);
}

/** Nearest compass point to a bearing at the given precision. */
export function bearingToCompassPoint(bearing: number, precision: DirectionPrecision = 16): CompassPoint {
  const sector = 360 / precision;
  const idx = Math.round(normalizeBearing(bearing) / sector) % precision;
  return compassPointsFor(precision)[idx]!;
}
