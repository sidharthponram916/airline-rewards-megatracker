import type { Region } from "@/types";
import { REGIONS } from "@/types";
import type { CityIndex } from "@/lib/geography/nearest-city";
import { GENERATOR_VERSION, officialDailyChallenge } from "@/lib/game/challenge-generator";
import { GameError, ROUNDS, continueJourney, createGameState, deriveRoundResults, startGame, submitGuess, summarizeJourney } from "@/lib/game/game-engine";
import { daysBetween, isUtcDateString, utcToday } from "@/lib/game/dates";

/**
 * Authoritative Daily Challenge scoring, shared by the browser build and the `submit-daily`
 * Supabase Edge Function (bundled by scripts/build-edge.mts). The server never trusts a client
 * score: it regenerates the day's puzzle from (date, region), replays the submitted guesses
 * through the same engine transitions the game uses, and scores them itself.
 */

export interface OfficialDailyScore {
  date: string;
  region: Region;
  generatorVersion: number;
  guesses: number[];
  roundScores: number[];
  total: number;
  driftKm: number;
}

export type DailyScoreError = {
  error: "invalid-request" | "date-closed" | "stale-puzzle" | "invalid-guesses";
  message: string;
};

/** A Daily may be posted on its own UTC date, or the next day (a game that spanned midnight). */
export const DAILY_POSTING_DAYS = 1;

export function scoreDailySubmission(index: CityIndex, body: unknown, now: Date = new Date()): OfficialDailyScore | DailyScoreError {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const { date, region, guesses, fingerprint } = b;
  if (typeof date !== "string" || !isUtcDateString(date)) return { error: "invalid-request", message: "Invalid date." };
  if (typeof region !== "string" || !REGIONS.includes(region as Region)) return { error: "invalid-request", message: "Invalid region." };
  if (!Array.isArray(guesses) || guesses.length !== ROUNDS || !guesses.every((g) => Number.isSafeInteger(g) && g > 0)) {
    return { error: "invalid-request", message: `Expected ${ROUNDS} city IDs.` };
  }
  if (fingerprint !== undefined && typeof fingerprint !== "string") return { error: "invalid-request", message: "Invalid fingerprint." };

  const age = daysBetween(date, utcToday(now));
  if (age < 0 || age > DAILY_POSTING_DAYS) return { error: "date-closed", message: "Posting for this Daily has closed." };

  const challenge = officialDailyChallenge(index, date, region as Region);
  if (fingerprint !== undefined && fingerprint !== challenge.fingerprint) {
    return { error: "stale-puzzle", message: "This puzzle doesn’t match today’s official Daily. Refresh the page to update the game." };
  }

  // Replay with the game's own transitions: unknown, repeated or out-of-region cities are rejected.
  let state = startGame(challenge, createGameState(challenge), index);
  try {
    for (const cityId of guesses as number[]) {
      state = submitGuess(challenge, state, cityId, index);
      state = continueJourney(challenge, state, index);
    }
  } catch (err) {
    if (err instanceof GameError) return { error: "invalid-guesses", message: err.message };
    throw err;
  }

  const results = deriveRoundResults(challenge, state.guesses, index);
  const summary = summarizeJourney(challenge, results, index)!;
  return {
    date,
    region: region as Region,
    generatorVersion: GENERATOR_VERSION,
    guesses: state.guesses,
    roundScores: results.map((r) => r.score),
    total: summary.totalScore,
    driftKm: Math.round(summary.driftKm),
  };
}
