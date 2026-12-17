import { readFileSync } from "node:fs";
import path from "node:path";
import { parseDataset, type RawDataset } from "@/lib/data/dataset";
import { CityIndex } from "@/lib/geography";
import type { City } from "@/types";

let cached: { cities: City[]; index: CityIndex } | null = null;

export function loadTestData() {
  if (!cached) {
    const raw = JSON.parse(readFileSync(path.resolve(__dirname, "../../public/data/cities.v1.json"), "utf8")) as RawDataset;
    const cities = parseDataset(raw);
    cached = { cities, index: new CityIndex(cities) };
  }
  return cached;
}

export function cityNamed(name: string, country?: string): City {
  const { cities } = loadTestData();
  const c = cities.find((x) => x.name === name && (!country || x.countryCode === country));
  if (!c) throw new Error(`Test city not found: ${name}`);
  return c;
}
