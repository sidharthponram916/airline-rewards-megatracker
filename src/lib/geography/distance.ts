import type { Coordinates } from "@/types";
import { EARTH_RADIUS_KM, KM_PER_MILE, toRadians } from "./constants";

/** Great-circle distance in kilometres using the haversine formula. */
export function haversineDistance(a: Coordinates, b: Coordinates): number {
  const φ1 = toRadians(a.lat);
  const φ2 = toRadians(b.lat);
  const Δφ = φ2 - φ1;
  const Δλ = toRadians(b.lon - a.lon);
  const h = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const kmToMiles = (km: number): number => km / KM_PER_MILE;
export const milesToKm = (mi: number): number => mi * KM_PER_MILE;
