import type { City, Difficulty, Region } from "@/types";
import { CityIndex } from "@/lib/geography/nearest-city";
import { inContiguousUS } from "./us-outline";

/**
 * Difficulty = how recognisable the starting city is (tiers below). Answers are the same for every
 * difficulty: any city of 10,000+ people in the region (see `answerPool`).
 * Directions, distances and the scoring formula are identical for every difficulty.
 *
 * World starting cities:
 *  Easy   — curated, globally iconic cities (London, Paris, Tokyo, New York, Dubai…)
 *  Medium — well-known cities outside the icons (Porto, Calgary, Stuttgart, Busan, Valencia…)
 *  Hard   — less familiar but identifiable cities (Brno, Oulu, Tartu, Plovdiv, Windhoek…)
 *
 * Medium and hard are classified by a recognisability score that combines four signals, then
 * curated overrides are applied on top:
 *
 *   score = sitelinks                         (Wikipedia/Wikimedia coverage — global fame)
 *         + 30 · log10(population / 100k)     (size; damped, since population ≠ fame)
 *         + 10 if national capital
 *         + 10 if the largest city in its country (geographic significance)
 */
export const DIFFICULTY_SCORE = {
  mediumMin: 190,
  hardMin: 128,
  /** Hard cities must be real cities, not villages: a population floor unless they are capitals. */
  hardMinPopulation: 75_000,
  /** Starting cities stay out of the deep polar regions (Oulu at 65°N and Reykjavík at 64°N are fine). */
  maxAbsLatitude: 67,
} as const;

type CuratedCity = readonly [name: string, countryCode: string];

/** Globally iconic cities — the whole Easy tier. */
export const EASY_CITIES: readonly CuratedCity[] = [
  ["London", "GB"], ["Paris", "FR"], ["Tokyo", "JP"], ["New York City", "US"], ["Dubai", "AE"],
  ["Rome", "IT"], ["Madrid", "ES"], ["Barcelona", "ES"], ["Berlin", "DE"], ["Munich", "DE"],
  ["Amsterdam", "NL"], ["Brussels", "BE"], ["Vienna", "AT"], ["Prague", "CZ"], ["Budapest", "HU"],
  ["Warsaw", "PL"], ["Athens", "GR"], ["Lisbon", "PT"], ["Dublin", "IE"], ["Edinburgh", "GB"],
  ["Copenhagen", "DK"], ["Stockholm", "SE"], ["Oslo", "NO"], ["Helsinki", "FI"], ["Reykjavík", "IS"],
  ["Zürich", "CH"], ["Geneva", "CH"], ["Milan", "IT"], ["Venice", "IT"], ["Florence", "IT"],
  ["Moscow", "RU"], ["Saint Petersburg", "RU"], ["Istanbul", "TR"], ["Cairo", "EG"], ["Jerusalem", "IL"],
  ["Doha", "QA"], ["Mumbai", "IN"], ["New Delhi", "IN"], ["Beijing", "CN"], ["Shanghai", "CN"],
  ["Hong Kong", "HK"], ["Seoul", "KR"], ["Kyoto", "JP"], ["Osaka", "JP"], ["Bangkok", "TH"],
  ["Singapore", "SG"], ["Kuala Lumpur", "MY"], ["Jakarta", "ID"], ["Manila", "PH"], ["Sydney", "AU"],
  ["Melbourne", "AU"], ["Auckland", "NZ"], ["Los Angeles", "US"], ["San Francisco", "US"], ["Chicago", "US"],
  ["Washington", "US"], ["Boston", "US"], ["Miami", "US"], ["Las Vegas", "US"], ["Seattle", "US"],
  ["Toronto", "CA"], ["Vancouver", "CA"], ["Montréal", "CA"], ["Mexico City", "MX"], ["Havana", "CU"],
  ["Rio de Janeiro", "BR"], ["São Paulo", "BR"], ["Buenos Aires", "AR"], ["Lima", "PE"], ["Cape Town", "ZA"],
  ["Nairobi", "KE"], ["Marrakesh", "MA"],
];

/** Pinned to Medium regardless of score (city-proper populations can understate them). */
export const MEDIUM_CITIES: readonly CuratedCity[] = [
  ["Porto", "PT"], ["Calgary", "CA"], ["Stuttgart", "DE"], ["Busan", "KR"], ["Valencia", "ES"],
  ["Sevilla", "ES"], ["Lyon", "FR"], ["Kraków", "PL"], ["Salzburg", "AT"], ["Brugge", "BE"],
];

/** Pinned to Hard regardless of score. */
export const HARD_CITIES: readonly CuratedCity[] = [
  ["Brno", "CZ"], ["Oulu", "FI"], ["Tartu", "EE"], ["Plovdiv", "BG"], ["Windhoek", "NA"],
];

/** Never used as starting cities: boroughs/districts that GeoNames lists as separate places. */
export const EXCLUDED_START_CITIES: readonly CuratedCity[] = [
  ["Queens", "US"], ["Brooklyn", "US"], ["Manhattan", "US"], ["The Bronx", "US"], ["Staten Island", "US"],
];

export function recognisabilityScore(city: City, largestInCountry: boolean): number {
  return (
    city.sitelinks +
    30 * Math.log10(Math.max(city.population, 10_000) / 100_000) +
    (city.isCapital ? 10 : 0) +
    (largestInCountry ? 10 : 0)
  );
}

export interface DifficultyTiers {
  easy: City[];
  medium: City[];
  hard: City[];
  /** Curated entries that couldn't be found in the dataset (should be empty — checked in tests). */
  unresolved: string[];
}

function resolve(cities: readonly City[], list: readonly CuratedCity[], unresolved: string[]): Set<number> {
  const out = new Set<number>();
  for (const [name, cc] of list) {
    // If a name repeats within a country, the most populous entry is meant.
    const match = cities.filter((c) => c.name === name && c.countryCode === cc).sort((a, b) => b.population - a.population)[0];
    if (match) out.add(match.id);
    else unresolved.push(`${name}, ${cc}`);
  }
  return out;
}

/** Classifies every eligible world starting city. Output lists are sorted by ID for stable seeded selection. */
export function classifyStartCities(cities: readonly City[]): DifficultyTiers {
  const unresolved: string[] = [];
  const easyIds = resolve(cities, EASY_CITIES, unresolved);
  const mediumIds = resolve(cities, MEDIUM_CITIES, unresolved);
  const hardIds = resolve(cities, HARD_CITIES, unresolved);
  const excluded = resolve(cities, EXCLUDED_START_CITIES, unresolved);

  const largest = new Map<string, City>();
  for (const c of cities) {
    const cur = largest.get(c.countryCode);
    if (!cur || c.population > cur.population) largest.set(c.countryCode, c);
  }

  const tiers: DifficultyTiers = { easy: [], medium: [], hard: [], unresolved };
  for (const c of [...cities].sort((a, b) => a.id - b.id)) {
    if (excluded.has(c.id) || Math.abs(c.lat) > DIFFICULTY_SCORE.maxAbsLatitude) continue;
    if (easyIds.has(c.id)) tiers.easy.push(c);
    else if (mediumIds.has(c.id)) tiers.medium.push(c);
    else if (hardIds.has(c.id)) tiers.hard.push(c);
    else {
      const score = recognisabilityScore(c, largest.get(c.countryCode) === c);
      if (score >= DIFFICULTY_SCORE.mediumMin) tiers.medium.push(c);
      else if (score >= DIFFICULTY_SCORE.hardMin && (c.population >= DIFFICULTY_SCORE.hardMinPopulation || c.isCapital)) tiers.hard.push(c);
    }
  }
  return tiers;
}

// ---------------------------------------------------------------------------------------------
// USA
// ---------------------------------------------------------------------------------------------

/** States outside the contiguous US. */
const NON_CONTIGUOUS_STATES = new Set(["Alaska", "Hawaii"]);

/** A city a player may pick in USA mode: any dataset city in the lower 48 states or DC. */
export function isContiguousUSCity(c: City): boolean {
  return c.countryCode === "US" && !!c.admin1 && !NON_CONTIGUOUS_STATES.has(c.admin1);
}

/**
 * US recognisability: sitelinks plus damped population. No capital/largest-city bonus — those are
 * national signals that don't separate US cities.
 */
export function usRecognisabilityScore(city: City): number {
  return city.sitelinks + 30 * Math.log10(Math.max(city.population, 10_000) / 100_000);
}

export const US_DIFFICULTY_SCORE = {
  /** Medium starting cities: well known nationally (Sacramento, Indianapolis, Nashville…). */
  mediumMin: 140,
  /** Hard starting cities: real regional centres (Topeka, Spokane, Fargo, Lubbock…). */
  hardMin: 95,
  hardMinPopulation: 75_000,
} as const;

/** Iconic US cities — the USA Easy starting tier. */
export const US_EASY_CITIES: readonly CuratedCity[] = [
  ["New York City", "US"], ["Los Angeles", "US"], ["Chicago", "US"], ["San Francisco", "US"], ["Washington", "US"],
  ["Boston", "US"], ["Miami", "US"], ["Las Vegas", "US"], ["Seattle", "US"], ["New Orleans", "US"],
  ["Atlanta", "US"], ["Houston", "US"], ["Philadelphia", "US"], ["Denver", "US"], ["Dallas", "US"],
  ["Phoenix", "US"], ["San Diego", "US"], ["Austin", "US"], ["Nashville", "US"], ["Detroit", "US"],
  ["Orlando", "US"], ["Salt Lake City", "US"],
];

/** Classifies every eligible USA starting city. Sorted by ID. */
export function classifyUSStartCities(cities: readonly City[]): DifficultyTiers {
  const unresolved: string[] = [];
  const easyIds = resolve(cities, US_EASY_CITIES, unresolved);
  const excluded = resolve(cities, EXCLUDED_START_CITIES, unresolved);
  const tiers: DifficultyTiers = { easy: [], medium: [], hard: [], unresolved };
  for (const c of [...cities].sort((a, b) => a.id - b.id)) {
    if (!isContiguousUSCity(c) || excluded.has(c.id)) continue;
    if (easyIds.has(c.id)) {
      tiers.easy.push(c);
      continue;
    }
    const score = usRecognisabilityScore(c);
    if (score >= US_DIFFICULTY_SCORE.mediumMin) tiers.medium.push(c);
    else if (score >= US_DIFFICULTY_SCORE.hardMin && c.population >= US_DIFFICULTY_SCORE.hardMinPopulation) tiers.hard.push(c);
  }
  return tiers;
}

// ---------------------------------------------------------------------------------------------
// Answer pools
// ---------------------------------------------------------------------------------------------

/**
 * Which cities targets are built around, the simulated players choose from, and the revealed best
 * answer comes from: every city in the region with at least this population, for every difficulty.
 * Difficulty only sets the starting city; answers can be any real town, not just famous ones.
 */
export const MIN_ANSWER_POPULATION = 10_000;

function inAnswerPool(c: City, region: Region, excluded: Set<number>): boolean {
  return !excluded.has(c.id) && isGuessable(c, region);
}

interface RegionCache {
  tiers: Partial<Record<Region, DifficultyTiers>>;
  pools: Map<string, CityIndex>;
}

const cache = new WeakMap<CityIndex, RegionCache>();

function cacheFor(index: CityIndex): RegionCache {
  let c = cache.get(index);
  if (!c) {
    c = { tiers: {}, pools: new Map() };
    cache.set(index, c);
  }
  return c;
}

/** Starting-city tiers for a region (memoised per index). */
export function startCityTiers(index: CityIndex, region: Region = "world"): DifficultyTiers {
  const c = cacheFor(index);
  return (c.tiers[region] ??= region === "usa" ? classifyUSStartCities(index.cities) : classifyStartCities(index.cities));
}

/** Spatial index of the answer pool for a mode (memoised per index). */
export function answerPool(index: CityIndex, region: Region, difficulty: Difficulty): CityIndex {
  const c = cacheFor(index);
  const key = `${region}:${difficulty}`;
  let pool = c.pools.get(key);
  if (!pool) {
    const excluded = resolve(index.cities, EXCLUDED_START_CITIES, []);
    pool = new CityIndex(index.cities.filter((city) => inAnswerPool(city, region, excluded)));
    c.pools.set(key, pool);
  }
  return pool;
}

/** Whether a player may pick this city in a region (10,000+ people, and in the lower 48 for USA). */
export function isGuessable(city: City, region: Region): boolean {
  return city.population >= MIN_ANSWER_POPULATION && (region === "world" || isContiguousUSCity(city));
}

/** Whether a target point lies inside the region's bounds. */
export function inRegion(point: { lat: number; lon: number }, region: Region): boolean {
  return region === "world" || inContiguousUS(point);
}

export const DIFFICULTY_LABEL: Record<Difficulty, { name: string; blurb: string }> = {
  easy: { name: "Easy", blurb: "Famous starting city, any town of 10,000+ as answers" },
  medium: { name: "Medium", blurb: "Well-known starting city, any town of 10,000+ as answers" },
  hard: { name: "Hard", blurb: "Lesser-known starting city, any town of 10,000+ as answers" },
};

export const REGION_LABEL: Record<Region, { name: string; short: string; blurb: string }> = {
  world: { name: "World", short: "World", blurb: "Anywhere on Earth" },
  usa: { name: "USA", short: "USA", blurb: "Contiguous United States, shorter legs" },
};

export function modeLabel(region: Region, difficulty: Difficulty, variant = 1): string {
  return `${REGION_LABEL[region].short} · ${DIFFICULTY_LABEL[difficulty].name}${variant > 1 ? ` · Puzzle ${variant}` : ""}`;
}

/** Example starting cities shown in the mode picker (checked against the tiers in tests). */
export const MODE_EXAMPLES: Record<Region, Record<Difficulty, readonly string[]>> = {
  world: { easy: ["London", "Tokyo", "New York"], medium: ["Porto", "Calgary", "Busan"], hard: ["Brno", "Oulu", "Windhoek"] },
  usa: { easy: ["New York", "Chicago", "Miami"], medium: ["Sacramento", "Omaha", "Pittsburgh"], hard: ["Topeka", "Spokane", "Fargo"] },
};
