import type { City } from "@/types";
import { isMajorCity } from "./major-cities";

export const DATASET_URL = "/data/cities.v1.json";
export const WORLD_URL = "/data/countries-110m.json";

/** Compact on-disk format produced by scripts/build-dataset.ts. */
export interface RawDataset {
  version: number;
  attribution: string;
  generatedAt: string;
  countries: [code: string, name: string, continent: string][];
  admin1: string[];
  cities: [
    id: number,
    name: string,
    countryIdx: number,
    admin1Idx: number,
    lat: number,
    lon: number,
    population: number,
    flags: number,
    alternates: string,
    prominence: number,
    sitelinks: number,
  ][];
}

export function parseDataset(raw: RawDataset): City[] {
  if (raw.version !== 1 || !Array.isArray(raw.cities)) throw new Error("Unsupported dataset version");
  const cities = raw.cities.map(([id, name, ci, ai, lat, lon, population, flags, alts, prominence, sitelinks]) => {
    const country = raw.countries[ci];
    return {
      id,
      name,
      alternateNames: alts ? alts.split("|") : [],
      countryCode: country?.[0] ?? "",
      countryName: country?.[1] ?? "",
      continent: country?.[2] ?? "",
      admin1: ai >= 0 ? (raw.admin1[ai] ?? null) : null,
      lat,
      lon,
      population,
      isCapital: (flags & 1) === 1,
      prominence: prominence ?? 0,
      sitelinks: sitelinks ?? 0,
      isMajor: false,
    };
  });
  for (const c of cities) c.isMajor = isMajorCity(c);
  return cities;
}

let pending: Promise<City[]> | null = null;

/** Fetches and parses the city dataset once per page load. */
export function loadCities(): Promise<City[]> {
  if (!pending) {
    pending = fetch(DATASET_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load city data (${res.status})`);
        return res.json() as Promise<RawDataset>;
      })
      .then(parseDataset)
      .catch((err: unknown) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}
