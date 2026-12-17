import type { City, Coordinates } from "@/types";
import { EARTH_RADIUS_KM, toRadians } from "./constants";

export interface NearestMatch {
  city: City;
  distanceKm: number;
}

/**
 * Spatial index for nearest-city queries. Each city is stored as a unit vector, so the nearest
 * city on the sphere is simply the one with the largest dot product — exact, pole- and
 * date-line-safe, and ~3 multiplications per city.
 */
export class CityIndex {
  readonly cities: readonly City[];
  private readonly xyz: Float64Array;
  private readonly byId: Map<number, City>;

  constructor(cities: readonly City[]) {
    this.cities = cities;
    this.xyz = new Float64Array(cities.length * 3);
    this.byId = new Map();
    cities.forEach((c, i) => {
      const [x, y, z] = toUnitVector(c);
      this.xyz[i * 3] = x;
      this.xyz[i * 3 + 1] = y;
      this.xyz[i * 3 + 2] = z;
      this.byId.set(c.id, c);
    });
  }

  get(id: number): City | undefined {
    return this.byId.get(id);
  }

  /** Nearest eligible city to a coordinate, skipping any IDs in `exclude`. */
  nearest(target: Coordinates, exclude?: ReadonlySet<number>): NearestMatch | null {
    return this.kNearest(target, 1, exclude)[0] ?? null;
  }

  /** k nearest eligible cities, closest first. */
  kNearest(target: Coordinates, k: number, exclude?: ReadonlySet<number>): NearestMatch[] {
    const [tx, ty, tz] = toUnitVector(target);
    const best: { i: number; dot: number }[] = [];
    const n = this.cities.length;
    for (let i = 0; i < n; i++) {
      const dot = this.xyz[i * 3]! * tx + this.xyz[i * 3 + 1]! * ty + this.xyz[i * 3 + 2]! * tz;
      if (best.length === k && dot <= best[k - 1]!.dot) continue;
      if (exclude && exclude.has(this.cities[i]!.id)) continue;
      let pos = best.length;
      while (pos > 0 && best[pos - 1]!.dot < dot) pos--;
      best.splice(pos, 0, { i, dot });
      if (best.length > k) best.pop();
    }
    return best.map(({ i, dot }) => ({
      city: this.cities[i]!,
      distanceKm: EARTH_RADIUS_KM * Math.acos(Math.max(-1, Math.min(1, dot))),
    }));
  }
}

function toUnitVector(c: Coordinates): [number, number, number] {
  const φ = toRadians(c.lat);
  const λ = toRadians(c.lon);
  return [Math.cos(φ) * Math.cos(λ), Math.cos(φ) * Math.sin(λ), Math.sin(φ)];
}
