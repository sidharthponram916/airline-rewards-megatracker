import type { Rating, Region } from "@/types";

/** Tunable scoring constants — adjust after playtesting. */
export const SCORING = {
  maxRoundScore: 1000,
  rounds: 5,
  /** Errors are normalised by max(targetDistance, minNormalizationKm). */
  minNormalizationKm: 300,
  /**
   * Steepness of the Gaussian falloff, per region: score = max · exp(-k · (error/distance)²).
   * USA (2): near misses stay near-perfect while medium misses still earn partial credit
   * (missing by half the leg ≈ 607; by the whole leg ≈ 135).
   * World (1): more forgiving, since World legs are long and the city grid is sparser
   * (half the leg ≈ 779; the whole leg ≈ 368).
   */
  falloff: { world: 1, usa: 2 },
} as const satisfies { falloff: Record<Region, number> } & Record<string, unknown>;

export const MAX_TOTAL_SCORE = SCORING.maxRoundScore * SCORING.rounds;

function gaussianScore(errorKm: number, targetDistanceKm: number, falloff: number): number {
  if (!Number.isFinite(errorKm) || errorKm < 0) return 0;
  const normalizedError = errorKm / Math.max(targetDistanceKm, SCORING.minNormalizationKm);
  const raw = Math.round(SCORING.maxRoundScore * Math.exp(-falloff * normalizedError ** 2));
  return Math.max(0, Math.min(SCORING.maxRoundScore, raw));
}

/** The score a player earns for a round, using the region's falloff (client and server share this). */
export function scoreRound(errorKm: number, targetDistanceKm: number, region: Region): number {
  return gaussianScore(errorKm, targetDistanceKm, SCORING.falloff[region]);
}

/**
 * Falloff the puzzle generator uses to judge solvability. Deliberately frozen and independent of
 * the player-facing `SCORING.falloff`: generation decisions must never change when scoring is
 * tuned, or every future puzzle (and every saved game's fingerprint) would change with it.
 */
export const SOLVABILITY_FALLOFF = 4;

/** Strict "how good is the best answer" measure used only by the challenge generator. */
export function solvabilityScore(errorKm: number, targetDistanceKm: number): number {
  return gaussianScore(errorKm, targetDistanceKm, SOLVABILITY_FALLOFF);
}

/** Inverse of scoreRound: the largest error that still earns `score`. */
export function errorForScore(score: number, targetDistanceKm: number, region: Region): number {
  const s = Math.max(1, Math.min(SCORING.maxRoundScore, score)) / SCORING.maxRoundScore;
  return Math.sqrt(-Math.log(s) / SCORING.falloff[region]) * Math.max(targetDistanceKm, SCORING.minNormalizationKm);
}

export interface RatingInfo {
  rating: Rating;
  label: string;
  emoji: string;
  /** Short, non-colour glyph so performance is never conveyed by colour alone. */
  glyph: string;
}

const RATINGS: { min: number; info: RatingInfo }[] = [
  { min: 950, info: { rating: "exceptional", label: "Exceptional", emoji: "🟩", glyph: "★" } },
  { min: 800, info: { rating: "great", label: "Great", emoji: "🟩", glyph: "●" } },
  { min: 600, info: { rating: "good", label: "Good", emoji: "🟨", glyph: "◐" } },
  { min: 300, info: { rating: "off-course", label: "Off course", emoji: "🟧", glyph: "◌" } },
  { min: 0, info: { rating: "lost", label: "Lost", emoji: "🟥", glyph: "×" } },
];

export function ratingFor(score: number): RatingInfo {
  return (RATINGS.find((r) => score >= r.min) ?? RATINGS[RATINGS.length - 1]!).info;
}
