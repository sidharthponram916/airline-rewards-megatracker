import type { Coordinates } from "@/types";
import { EARTH_RADIUS_KM, toDegrees, toRadians } from "./constants";
import { clampLatitude, normalizeLongitude } from "./normalize";

/**
 * Destination reached by travelling `distanceKm` along a great circle from `origin` with the
 * given initial bearing. Result longitude is normalised to [-180, 180) so routes crossing the
 * international date line remain valid; paths over a pole are handled naturally by the
 * spherical formulae.
 */
export function destinationPoint(origin: Coordinates, bearing: number, distanceKm: number): Coordinates {
  const δ = distanceKm / EARTH_RADIUS_KM;
  const θ = toRadians(bearing);
  const φ1 = toRadians(origin.lat);
  const λ1 = toRadians(origin.lon);
  const sinφ2 = Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ);
  const φ2 = Math.asin(Math.max(-1, Math.min(1, sinφ2)));
  const y = Math.sin(θ) * Math.sin(δ) * Math.cos(φ1);
  const x = Math.cos(δ) - Math.sin(φ1) * sinφ2;
  const λ2 = λ1 + Math.atan2(y, x);
  return { lat: clampLatitude(toDegrees(φ2)), lon: normalizeLongitude(toDegrees(λ2)) };
}

/** Intermediate points along the great circle between a and b (inclusive), for drawing arcs. */
export function greatCirclePoints(a: Coordinates, b: Coordinates, segments = 32): Coordinates[] {
  const φ1 = toRadians(a.lat), λ1 = toRadians(a.lon);
  const φ2 = toRadians(b.lat), λ2 = toRadians(b.lon);
  const d = 2 * Math.asin(Math.sqrt(Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2));
  if (d === 0) return [a, b];
  const points: Coordinates[] = [];
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    points.push({ lat: toDegrees(Math.atan2(z, Math.hypot(x, y))), lon: toDegrees(Math.atan2(y, x)) });
  }
  return points;
}
