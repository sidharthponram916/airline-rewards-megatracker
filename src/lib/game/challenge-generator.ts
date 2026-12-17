import type { Challenge, City, CompassPoint, Coordinates, Difficulty, GameType, NavigationInstruction, Region, RoundConfig } from "@/types";
import {
  CityIndex,
  angularDifference,
  compassPointToBearing,
  compassPointsFor,
  destinationPoint,
} from "@/lib/geography";
import { answerPool, inRegion, startCityTiers } from "@/lib/data/difficulty";
import { createRandom, pick, shuffle, type Random } from "./seeded-random";
import { solvabilityScore } from "./scoring";
import { nextUtcMidnight, puzzleNumberFor } from "./dates";

/**
 * Puzzle generation version, part of every seed. Bump when generation logic or the city dataset
 * changes, since either changes future puzzles. Saved progress carries a puzzle fingerprint, so
 * attempts made against an older puzzle are detected rather than misapplied.
 */
export const GENERATOR_VERSION = 3;

/**
 * The seed is derived exclusively from the UTC date, region, difficulty, variant and generator
 * version — never from storage, session, device or user. Every random decision in generation
 * (starting city, directions, distances, validation order, fallbacks) draws from this one seeded
 * stream.
 */
export function challengeSeed(utcDate: string, region: Region, difficulty: Difficulty, variant = 1): string {
  return `compass:v${GENERATOR_VERSION}:${utcDate}:${region}:${difficulty}:${variant}`;
}

export function challengeId(utcDate: string, region: Region, difficulty: Difficulty, variant: number): string {
  return `${utcDate}:${region}:${difficulty}:${variant}`;
}

/** World rounds: legs grow from a few hundred km to intercontinental. */
export const ROUND_CONFIGS: readonly RoundConfig[] = [
  { round: 1, minDistanceKm: 300, maxDistanceKm: 800, distanceStepKm: 50, precision: 4 },
  { round: 2, minDistanceKm: 500, maxDistanceKm: 1500, distanceStepKm: 100, precision: 8 },
  { round: 3, minDistanceKm: 1000, maxDistanceKm: 2500, distanceStepKm: 100, precision: 8 },
  { round: 4, minDistanceKm: 1500, maxDistanceKm: 4000, distanceStepKm: 250, precision: 16 },
  { round: 5, minDistanceKm: 2500, maxDistanceKm: 6000, distanceStepKm: 250, precision: 16 },
];

/** USA rounds: scaled to fit inside the contiguous US (≈4,500 km coast to coast). */
export const USA_ROUND_CONFIGS: readonly RoundConfig[] = [
  { round: 1, minDistanceKm: 200, maxDistanceKm: 600, distanceStepKm: 50, precision: 8 },
  { round: 2, minDistanceKm: 300, maxDistanceKm: 800, distanceStepKm: 50, precision: 8 },
  { round: 3, minDistanceKm: 400, maxDistanceKm: 1200, distanceStepKm: 100, precision: 8 },
  { round: 4, minDistanceKm: 600, maxDistanceKm: 1600, distanceStepKm: 100, precision: 16 },
  { round: 5, minDistanceKm: 800, maxDistanceKm: 2400, distanceStepKm: 100, precision: 16 },
];

export function roundConfigsFor(region: Region): readonly RoundConfig[] {
  return region === "usa" ? USA_ROUND_CONFIGS : ROUND_CONFIGS;
}

/** Solvability thresholds (best achievable round score). */
export const GENERATION = {
  attemptsPerRound: 24,
  maxStartAttempts: 40,
  /** A city must exist near the intended target worth at least this score. */
  intendedMinScore: 900,
  /** Every simulated player route must still have a reachable city worth this much. */
  simulatedMinScore: 550,
  simulatedMeanScore: 800,
  /** Relaxed thresholds for the deterministic fallback search. */
  fallbackIntendedMinScore: 780,
  fallbackSimulatedMinScore: 350,
  /** Keep intended targets out of Antarctica and the high Arctic. */
  minTargetLat: -56,
  maxTargetLat: 71,
  /** Simulated players pick the k-th closest city each round (1 = expert … 8 = sloppy). */
  simulatedPickRanks: [1, 2, 3, 5, 8],
  /** Continent weights keep starting points varied instead of dominated by Asia's megacities. */
  startContinentWeights: { EU: 26, AS: 24, NA: 18, SA: 12, AF: 12, OC: 8 } as Record<string, number>,
} as const;

interface SimRoute {
  rank: number;
  position: City;
  visited: Set<number>;
}

interface Candidate {
  direction: CompassPoint;
  distanceKm: number;
}

interface Evaluation {
  intendedTarget: Coordinates;
  intendedBest: number;
  simScores: number[];
  quality: number;
}

const startPoolCache = new WeakMap<CityIndex, Map<string, Map<string, City[]>>>();

/**
 * Starting cities for a mode, grouped (each list sorted by city ID). World pools are grouped by
 * continent so starts are spread across the globe; the USA pool is a single group.
 */
export function startCityPool(index: CityIndex, region: Region, difficulty: Difficulty): Map<string, City[]> {
  let byMode = startPoolCache.get(index);
  if (!byMode) {
    byMode = new Map();
    startPoolCache.set(index, byMode);
  }
  const key = `${region}:${difficulty}`;
  let pool = byMode.get(key);
  if (!pool) {
    pool = new Map();
    for (const c of startCityTiers(index, region)[difficulty]) {
      const group = region === "usa" ? "US" : c.continent;
      if (region === "world" && !(group in GENERATION.startContinentWeights)) continue;
      const list = pool.get(group);
      if (list) list.push(c);
      else pool.set(group, [c]);
    }
    for (const list of pool.values()) list.sort((a, b) => a.id - b.id);
    byMode.set(key, pool);
  }
  return pool;
}

function pickStartCity(rng: Random, pool: Map<string, City[]>): City {
  if (pool.size === 1) return pick(rng, [...pool.values()][0]!);
  const continents = Object.keys(GENERATION.startContinentWeights).filter((k) => pool.has(k));
  const total = continents.reduce((sum, k) => sum + GENERATION.startContinentWeights[k]!, 0);
  let roll = rng() * total;
  for (const k of continents) {
    roll -= GENERATION.startContinentWeights[k]!;
    if (roll < 0) return pick(rng, pool.get(k)!);
  }
  return pick(rng, pool.get(continents[continents.length - 1]!)!);
}

function distanceOptions(cfg: RoundConfig): number[] {
  const out: number[] = [];
  for (let d = cfg.minDistanceKm; d <= cfg.maxDistanceKm; d += cfg.distanceStepKm) out.push(d);
  return out;
}

/** Best achievable score from a position (integer-km quantised for cross-engine determinism). */
function bestScore(index: CityIndex, target: Coordinates, distanceKm: number, exclude?: ReadonlySet<number>): number {
  const match = index.nearest(target, exclude);
  if (!match) return 0;
  return solvabilityScore(Math.round(match.distanceKm), distanceKm);
}

function evaluate(
  region: Region,
  index: CityIndex,
  intendedPosition: Coordinates,
  routes: SimRoute[],
  startId: number,
  cand: Candidate,
): Evaluation | null {
  const bearing = compassPointToBearing(cand.direction);
  const intendedTarget = destinationPoint(intendedPosition, bearing, cand.distanceKm);
  if (intendedTarget.lat < GENERATION.minTargetLat || intendedTarget.lat > GENERATION.maxTargetLat) return null;
  if (!inRegion(intendedTarget, region)) return null;
  // Prompts are applied from the player's actual city, so every simulated player's target must
  // also stay in the region (USA mode: no prompts pointing past Key West or into Canada).
  const simTargets = routes.map((r) => destinationPoint(r.position, bearing, cand.distanceKm));
  if (!simTargets.every((t) => inRegion(t, region))) return null;
  const intendedBest = bestScore(index, intendedTarget, cand.distanceKm, new Set([startId]));
  const simScores = routes.map((r, i) => bestScore(index, simTargets[i]!, cand.distanceKm, r.visited));
  const mean = simScores.reduce((a, b) => a + b, 0) / Math.max(1, simScores.length);
  return { intendedTarget, intendedBest, simScores, quality: intendedBest + mean };
}

function passes(e: Evaluation, intendedMin: number, simMin: number, simMean: number): boolean {
  if (e.intendedBest < intendedMin) return false;
  if (e.simScores.some((s) => s < simMin)) return false;
  return e.simScores.reduce((a, b) => a + b, 0) / Math.max(1, e.simScores.length) >= simMean;
}

function advanceRoutes(index: CityIndex, routes: SimRoute[], bearing: number, distanceKm: number): boolean {
  for (const r of routes) {
    const target = destinationPoint(r.position, bearing, distanceKm);
    const options = index.kNearest(target, r.rank, r.visited);
    const next = options[options.length - 1];
    if (!next) return false;
    r.position = next.city;
    r.visited.add(next.city.id);
  }
  return true;
}

function tryBuildRoute(region: Region, index: CityIndex, start: City, rng: Random): NavigationInstruction[] | null {
  let intended: Coordinates = start;
  const routes: SimRoute[] = GENERATION.simulatedPickRanks.map((rank) => ({ rank, position: start, visited: new Set([start.id]) }));
  const instructions: NavigationInstruction[] = [];

  for (const cfg of roundConfigsFor(region)) {
    const points = compassPointsFor(cfg.precision);
    const distances = distanceOptions(cfg);
    const previous = instructions[instructions.length - 1];
    const notReversing = (c: Candidate) =>
      !previous || angularDifference(compassPointToBearing(c.direction), previous.bearing) < 150;

    let chosen: { cand: Candidate; evaluation: Evaluation } | null = null;
    for (let attempt = 0; attempt < GENERATION.attemptsPerRound && !chosen; attempt++) {
      const cand: Candidate = { direction: pick(rng, points), distanceKm: pick(rng, distances) };
      if (!notReversing(cand)) continue;
      const evaluation = evaluate(region, index, intended, routes, start.id, cand);
      if (evaluation && passes(evaluation, GENERATION.intendedMinScore, GENERATION.simulatedMinScore, GENERATION.simulatedMeanScore)) {
        chosen = { cand, evaluation };
      }
    }

    if (!chosen) {
      // Deterministic fallback: exhaustively search every instruction for this round (in a
      // seeded order) and keep the highest-quality one that meets the relaxed thresholds.
      const all = shuffle(rng, points.flatMap((direction) => distances.map((distanceKm) => ({ direction, distanceKm }))));
      for (const cand of all) {
        if (!notReversing(cand)) continue;
        const evaluation = evaluate(region, index, intended, routes, start.id, cand);
        if (!evaluation || !passes(evaluation, GENERATION.fallbackIntendedMinScore, GENERATION.fallbackSimulatedMinScore, 0)) continue;
        if (!chosen || evaluation.quality > chosen.evaluation.quality) chosen = { cand, evaluation };
      }
    }
    if (!chosen) return null;

    const bearing = compassPointToBearing(chosen.cand.direction);
    instructions.push({ round: cfg.round, direction: chosen.cand.direction, bearing, distanceKm: chosen.cand.distanceKm });
    intended = chosen.evaluation.intendedTarget;
    if (!advanceRoutes(index, routes, bearing, chosen.cand.distanceKm)) return null;
  }
  return instructions;
}

export interface GenerateOptions {
  index: CityIndex;
  region?: Region;
  difficulty: Difficulty;
  /** UTC date the challenge belongs to. */
  date: string;
  /** Which of the day's puzzles for this mode (1-based). */
  variant?: number;
  /** Defaults to the daily seed for (date, region, difficulty, variant). */
  seed?: string;
  /** Defaults to "daily". Classic puzzles are identified by their seed rather than their date. */
  type?: GameType;
}

/** Compact digest of a generated puzzle, used to validate saved progress. */
export function challengeFingerprint(startCityId: number, instructions: NavigationInstruction[]): string {
  return `v${GENERATOR_VERSION}:${startCityId}:${instructions.map((i) => `${i.direction}${i.distanceKm}`).join(",")}`;
}

export function generateChallenge({
  index: fullIndex,
  region = "world",
  difficulty,
  date,
  variant = 1,
  seed = challengeSeed(date, region, difficulty, variant),
  type = "daily",
}: GenerateOptions): Challenge {
  // Targets and simulated players use the mode's answer pool, so the best answer to every round
  // is as recognisable as the starting city. The starting city comes from the difficulty's tier.
  const index = answerPool(fullIndex, region, difficulty);
  const rng = createRandom(seed);
  const pool = startCityPool(fullIndex, region, difficulty);
  if (pool.size === 0) throw new Error(`No starting cities for ${region}/${difficulty}`);
  const rounds = roundConfigsFor(region);

  for (let attempt = 0; attempt < GENERATION.maxStartAttempts; attempt++) {
    const start = pickStartCity(rng, pool);
    const instructions = tryBuildRoute(region, index, start, rng);
    if (instructions) {
      return {
        id: type === "classic" ? `classic:${seed}` : challengeId(date, region, difficulty, variant),
        type,
        seed,
        date,
        region,
        difficulty,
        variant,
        puzzleNumber: puzzleNumberFor(date),
        startCityId: start.id,
        instructions,
        rounds: [...rounds],
        resetsAt: nextUtcMidnight(date),
        generatorVersion: GENERATOR_VERSION,
        fingerprint: challengeFingerprint(start.id, instructions),
      };
    }
  }
  throw new Error(`Unable to generate a solvable challenge for ${seed}`);
}

export function generateDailyChallenge(index: CityIndex, date: string, difficulty: Difficulty, region: Region = "world", variant = 1): Challenge {
  return generateChallenge({ index, region, difficulty, date, variant });
}

/**
 * Daily Challenge: one official puzzle per region per UTC day, the same for every player. It is
 * the region's Medium puzzle (variant 1), so it is reproducible from (date, region) alone — the
 * scoring Edge Function regenerates it exactly this way.
 */
export const DAILY_DIFFICULTY: Difficulty = "medium";

export function officialDailyChallenge(index: CityIndex, date: string, region: Region): Challenge {
  return generateDailyChallenge(index, date, DAILY_DIFFICULTY, region, 1);
}

/** A fresh random seed for an unlimited Classic game. */
export function newClassicSeed(random: () => number = Math.random): string {
  const id = Array.from({ length: 12 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(random() * 36)]).join("");
  return `compass:v${GENERATOR_VERSION}:classic:${id}`;
}

/** Classic: a randomly seeded puzzle (dated `date` only for display and stats). */
export function classicChallenge(index: CityIndex, region: Region, difficulty: Difficulty, seed: string, date: string): Challenge {
  return generateChallenge({ index, region, difficulty, date, variant: 1, seed, type: "classic" });
}
