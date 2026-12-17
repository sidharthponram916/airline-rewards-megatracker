import type { City } from "@/types";
import { CityIndex } from "@/lib/geography/nearest-city";

/**
 * What counts as a "major city" in Compass.
 *
 * Base metric: Wikimedia sitelinks — how many Wikipedia language editions (plus a few sister
 * projects) have a page about the place. It tracks how widely known a city is far better than
 * population, which GeoNames inflates for districts and prefecture-level "cities" (Pudong, Weifang).
 *
 * Major = at least MAJOR_CITY_MIN_SITELINKS sitelinks, or a national capital.
 * With the v1 dataset that is ≈1,050 cities (Paris 367 … cities around 100 sitelinks).
 *
 * Major cities are used for: validating every target the generator accepts,
 * simulated players, and the "best answer" revealed after each round. Players may still guess
 * ANY city in the dataset — a well-placed small town is scored exactly the same way.
 */
export const MAJOR_CITY_MIN_SITELINKS = 98;

export function isMajorCity(c: Pick<City, "sitelinks" | "isCapital">): boolean {
  return c.sitelinks >= MAJOR_CITY_MIN_SITELINKS || c.isCapital;
}

const cache = new WeakMap<CityIndex, CityIndex>();

/** Spatial index containing only major cities (memoised per full index). */
export function majorIndex(index: CityIndex): CityIndex {
  let major = cache.get(index);
  if (!major) {
    major = new CityIndex(index.cities.filter((c) => c.isMajor));
    cache.set(index, major);
  }
  return major;
}
