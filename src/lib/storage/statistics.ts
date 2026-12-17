import type { CompletedGameRecord, Difficulty, GameType, Region, Statistics } from "@/types";
import { daysBetween } from "@/lib/game/dates";
import { MAX_TOTAL_SCORE } from "@/lib/game/scoring";

export function emptyStatistics(): Statistics {
  return { gamesPlayed: 0, gamesCompleted: 0, currentStreak: 0, longestStreak: 0, lastCompletedDate: null, history: [] };
}

export function recordGameStarted(stats: Statistics): Statistics {
  return { ...stats, gamesPlayed: stats.gamesPlayed + 1 };
}

/**
 * Records a completed game. `date` is the puzzle's UTC date. The streak counts consecutive UTC
 * days with at least one completed Daily Challenge (either region), so playing both regions on
 * one day doesn't advance it twice; Classic games never affect it. Completing the same challenge
 * twice is ignored.
 */
export function recordGameCompleted(stats: Statistics, record: CompletedGameRecord, date: string): Statistics {
  if (stats.history.some((h) => h.challengeId === record.challengeId)) return stats;
  const next: Statistics = {
    ...stats,
    gamesCompleted: stats.gamesCompleted + 1,
    gamesPlayed: Math.max(stats.gamesPlayed, stats.gamesCompleted + 1),
    history: [...stats.history, record],
  };
  if (recordType(record) !== "daily") return next;
  const gap = stats.lastCompletedDate ? daysBetween(stats.lastCompletedDate, date) : null;
  if (gap !== null && gap <= 0) return next; // same day, or out-of-order: never rewinds a streak
  const currentStreak = gap === 1 ? stats.currentStreak + 1 : 1;
  return { ...next, currentStreak, longestStreak: Math.max(stats.longestStreak, currentStreak), lastCompletedDate: date };
}

/** The streak as it stands today: it lapses once a full UTC day passes without completion. */
export function effectiveStreak(stats: Statistics, today: string): number {
  if (!stats.lastCompletedDate) return 0;
  const gap = daysBetween(stats.lastCompletedDate, today);
  return gap >= 0 && gap <= 1 ? stats.currentStreak : 0;
}

export interface DerivedStatistics {
  averageScore: number | null;
  highestScore: number | null;
  averageDriftKm: number | null;
  distribution: { label: string; min: number; max: number; count: number }[];
}

export const DISTRIBUTION_BUCKET = 500;

export interface StatsFilter {
  type?: GameType;
  region?: Region;
  difficulty?: Difficulty;
}

/** Records before game types existed were all daily games. */
export function recordType(r: CompletedGameRecord): GameType {
  return r.type ?? "daily";
}

/** Records before regions existed were all World games. */
export function recordRegion(r: CompletedGameRecord): Region {
  return r.region ?? "world";
}

/** Filters history by mode; legacy records without a difficulty only appear when difficulty isn't filtered. */
export function filterHistory(stats: Statistics, filter: StatsFilter = {}): CompletedGameRecord[] {
  return stats.history.filter(
    (r) =>
      (!filter.type || recordType(r) === filter.type) &&
      (!filter.region || recordRegion(r) === filter.region) &&
      (!filter.difficulty || r.difficulty === filter.difficulty),
  );
}

export function deriveStatistics(stats: Statistics, filter: StatsFilter = {}): DerivedStatistics {
  const h = filterHistory(stats, filter);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const buckets = MAX_TOTAL_SCORE / DISTRIBUTION_BUCKET;
  const distribution = Array.from({ length: buckets }, (_, i) => {
    const min = i * DISTRIBUTION_BUCKET;
    const max = i === buckets - 1 ? MAX_TOTAL_SCORE : min + DISTRIBUTION_BUCKET - 1;
    return { label: `${min / 1000}k`, min, max, count: 0 };
  });
  for (const r of h) {
    const idx = Math.min(buckets - 1, Math.floor(r.score / DISTRIBUTION_BUCKET));
    distribution[idx]!.count++;
  }
  const average = avg(h.map((r) => r.score));
  const drift = avg(h.map((r) => r.driftKm));
  return {
    averageScore: average === null ? null : Math.round(average),
    highestScore: h.length ? Math.max(...h.map((r) => r.score)) : null,
    averageDriftKm: drift === null ? null : Math.round(drift),
    distribution,
  };
}

/** Defensive parse of stored statistics; drops malformed history entries. */
export function sanitizeStatistics(value: unknown): Statistics {
  const base = emptyStatistics();
  if (!value || typeof value !== "object") return base;
  const v = value as Partial<Statistics>;
  const num = (x: unknown, fallback = 0) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : fallback);
  const history = Array.isArray(v.history)
    ? v.history.filter(
        (r): r is CompletedGameRecord =>
          !!r &&
          typeof r === "object" &&
          typeof r.challengeId === "string" &&
          typeof r.score === "number" &&
          typeof r.driftKm === "number" &&
          Array.isArray(r.roundScores) &&
          typeof r.completedAt === "string",
      )
    : [];
  return {
    gamesPlayed: Math.max(num(v.gamesPlayed), history.length),
    gamesCompleted: Math.max(num(v.gamesCompleted), history.length),
    currentStreak: num(v.currentStreak),
    longestStreak: Math.max(num(v.longestStreak), num(v.currentStreak)),
    lastCompletedDate: typeof v.lastCompletedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.lastCompletedDate) ? v.lastCompletedDate : null,
    history,
  };
}
