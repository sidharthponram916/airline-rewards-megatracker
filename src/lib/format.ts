import type { DistanceUnit } from "@/types";
import { kmToMiles } from "@/lib/geography/distance";
import { bearingToCompassPoint, compassPointName } from "@/lib/geography/bearing";

export function convertDistance(km: number, unit: DistanceUnit): number {
  return unit === "mi" ? kmToMiles(km) : km;
}

/** "1,234 km" / "767 mi". Values are rounded to whole units. */
export function formatDistance(km: number, unit: DistanceUnit): string {
  return `${Math.round(convertDistance(km, unit)).toLocaleString("en-US")} ${unit}`;
}

/** Instruction distances are clean round numbers in km; in miles round to the nearest 10. */
export function formatInstructionDistance(km: number, unit: DistanceUnit): string {
  if (unit === "km") return `${km.toLocaleString("en-US")} km`;
  return `${(Math.round(kmToMiles(km) / 10) * 10).toLocaleString("en-US")} mi`;
}

export function formatBearing(bearing: number): string {
  return `${Math.round(bearing) % 360}°`;
}

export function describeBearing(bearing: number): string {
  return compassPointName(bearingToCompassPoint(bearing, 16));
}

export function formatScore(n: number): string {
  return n.toLocaleString("en-US");
}
