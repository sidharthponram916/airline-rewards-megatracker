import type { Challenge, City, Coordinates, GameState, JourneySummary, RoundResult } from "@/types";
import { CityIndex, angularDifference, destinationPoint, haversineDistance, initialBearing } from "@/lib/geography";
import { SCORING, ratingFor, scoreRound } from "./scoring";
import { answerPool, isGuessable } from "@/lib/data/difficulty";

export const GAME_SCHEMA_VERSION = 4;
export const ROUNDS = SCORING.rounds;

export type GameErrorCode =
  | "invalid-transition"
  | "unknown-city"
  | "city-already-visited"
  | "out-of-region"
  | "game-complete";

export class GameError extends Error {
  constructor(public readonly code: GameErrorCode, message: string) {
    super(message);
    this.name = "GameError";
  }
}

/**
 * Engine transitions. Each takes the current state and returns a new one (never mutates), and
 * throws GameError for anything invalid: starting twice, guessing outside the guessing phase,
 * duplicate or revisited cities, continuing a finished game.
 */

export function createGameState(challenge: Challenge): GameState {
  return {
    schemaVersion: GAME_SCHEMA_VERSION,
    challengeId: challenge.id,
    date: challenge.date,
    type: challenge.type,
    seed: challenge.seed,
    region: challenge.region,
    difficulty: challenge.difficulty,
    variant: challenge.variant,
    fingerprint: challenge.fingerprint,
    status: "not-started",
    guesses: [],
    currentRound: 0,
    roundScores: [],
    currentCityId: challenge.startCityId,
    finalScore: null,
    startedAt: null,
    completedAt: null,
  };
}

/** Zero-based index of the round currently being played or reviewed. */
export function currentRoundIndex(state: Pick<GameState, "status" | "guesses">): number {
  if (state.status === "round-result" || state.status === "completed") return Math.max(0, state.guesses.length - 1);
  return Math.min(state.guesses.length, ROUNDS - 1);
}

/** The city the player is standing in (while reviewing a result: the city they travelled from). */
function currentCityId(challenge: Challenge, state: Pick<GameState, "status" | "guesses">): number {
  return state.status === "guessing" || state.status === "not-started"
    ? (state.guesses[state.guesses.length - 1] ?? challenge.startCityId)
    : (state.guesses[state.guesses.length - 2] ?? challenge.startCityId);
}

/** Recomputes the derived snapshot fields from the guesses (the source of truth). */
export function withSnapshot(challenge: Challenge, state: GameState, index: CityIndex): GameState {
  const roundScores = deriveRoundResults(challenge, state.guesses, index).map((r) => r.score);
  return {
    ...state,
    currentRound: currentRoundIndex(state),
    roundScores,
    currentCityId: currentCityId(challenge, state),
    finalScore: state.status === "completed" ? roundScores.reduce((a, b) => a + b, 0) : null,
  };
}

export function startGame(challenge: Challenge, state: GameState, index: CityIndex, now: Date = new Date()): GameState {
  if (state.status !== "not-started") throw new GameError("invalid-transition", `Cannot start a game that is ${state.status}`);
  return withSnapshot(challenge, { ...state, status: "guessing", startedAt: now.toISOString() }, index);
}

/** Cities the player has occupied so far (start city first). */
export function visitedCityIds(challenge: Challenge, state: GameState): Set<number> {
  return new Set([challenge.startCityId, ...state.guesses]);
}

export function currentCity(challenge: Challenge, state: GameState, index: CityIndex): City {
  const id = currentCityId(challenge, state);
  const city = index.get(id);
  if (!city) throw new GameError("unknown-city", `City ${id} is not in the dataset`);
  return city;
}

export function submitGuess(challenge: Challenge, state: GameState, cityId: number, index: CityIndex): GameState {
  if (state.status !== "guessing") throw new GameError("invalid-transition", `Cannot submit a guess while ${state.status}`);
  if (state.guesses.length >= ROUNDS) throw new GameError("game-complete", "All rounds have been played");
  const city = index.get(cityId);
  if (!city) throw new GameError("unknown-city", `City ${cityId} is not in the dataset`);
  if (!isGuessable(city, challenge.region)) throw new GameError("out-of-region", "Pick a city in the contiguous United States");
  if (visitedCityIds(challenge, state).has(cityId)) throw new GameError("city-already-visited", "You have already visited this city");
  return withSnapshot(challenge, { ...state, status: "round-result", guesses: [...state.guesses, cityId] }, index);
}

export function continueJourney(challenge: Challenge, state: GameState, index: CityIndex, now: Date = new Date()): GameState {
  if (state.status !== "round-result") throw new GameError("invalid-transition", `Cannot continue while ${state.status}`);
  const next: GameState =
    state.guesses.length >= ROUNDS ? { ...state, status: "completed", completedAt: now.toISOString() } : { ...state, status: "guessing" };
  return withSnapshot(challenge, next, index);
}

/** Recomputes every round result from the challenge and guesses — results are never stored. */
export function deriveRoundResults(challenge: Challenge, guesses: readonly number[], index: CityIndex): RoundResult[] {
  const results: RoundResult[] = [];
  const start = index.get(challenge.startCityId);
  if (!start) throw new GameError("unknown-city", "Starting city missing from dataset");
  let from: City = start;
  let intended: Coordinates = start;
  const visited = new Set<number>([start.id]);
  const answers = answerPool(index, challenge.region, challenge.difficulty);

  guesses.slice(0, ROUNDS).forEach((guessId, i) => {
    const instruction = challenge.instructions[i];
    const guess = index.get(guessId);
    if (!instruction || !guess) throw new GameError("unknown-city", `Invalid guess for round ${i + 1}`);
    const localTarget = destinationPoint(from, instruction.bearing, instruction.distanceKm);
    intended = destinationPoint(intended, instruction.bearing, instruction.distanceKm);
    const errorKm = haversineDistance(guess, localTarget);
    const actualDistanceKm = haversineDistance(from, guess);
    const actualBearing = initialBearing(from, guess);
    // The revealed answer is the best city from the mode's answer pool still available from where
    // the player stood, so it is as recognisable as the difficulty promises.
    const closest = answers.nearest(localTarget, visited) ?? { city: guess, distanceKm: errorKm };
    const score = scoreRound(errorKm, instruction.distanceKm, challenge.region);
    results.push({
      round: i + 1,
      instruction,
      from,
      guess,
      localTarget,
      intendedTarget: intended,
      requestedDistanceKm: instruction.distanceKm,
      actualDistanceKm,
      requestedBearing: instruction.bearing,
      actualBearing,
      angularError: angularDifference(actualBearing, instruction.bearing),
      errorKm,
      score,
      rating: ratingFor(score).rating,
      closestCity: closest.city,
      closestCityErrorKm: closest.distanceKm,
    });
    visited.add(guess.id);
    from = guess;
  });
  return results;
}

/** The intended (perfect) route: start city followed by each instruction applied in turn. */
export function intendedRoute(challenge: Challenge, index: CityIndex): Coordinates[] {
  const start = index.get(challenge.startCityId);
  if (!start) return [];
  const route: Coordinates[] = [start];
  let pos: Coordinates = start;
  for (const ins of challenge.instructions) {
    pos = destinationPoint(pos, ins.bearing, ins.distanceKm);
    route.push(pos);
  }
  return route;
}

export function summarizeJourney(challenge: Challenge, results: RoundResult[], index: CityIndex): JourneySummary | null {
  if (results.length === 0) return null;
  const start = index.get(challenge.startCityId)!;
  const totalScore = results.reduce((sum, r) => sum + r.score, 0);
  const bestRound = results.reduce((best, r) => (r.score > best.score ? r : best));
  const finalCity = results[results.length - 1]!.guess;
  const route = intendedRoute(challenge, index);
  const intendedFinal = route[route.length - 1]!;
  return {
    totalScore,
    averageScore: Math.round(totalScore / results.length),
    bestRound,
    finalCity,
    intendedFinal,
    closestToIntendedFinal: answerPool(index, challenge.region, challenge.difficulty).nearest(intendedFinal)?.city ?? finalCity,
    driftKm: haversineDistance(finalCity, intendedFinal),
    totalDistanceKm: results.reduce((sum, r) => sum + r.actualDistanceKm, 0),
    intendedRoute: route,
    playerRoute: [start, ...results.map((r) => r.guess)],
  };
}

/**
 * Validates a restored game against its (regenerated) challenge. Returns a sanitised state with
 * a freshly derived snapshot, or null when the saved data can't belong to this puzzle — e.g. a
 * different puzzle, an older schema, or a fingerprint mismatch after a generator change.
 */
export function reconcileGameState(challenge: Challenge, stored: unknown, index: CityIndex): GameState | null {
  if (!stored || typeof stored !== "object") return null;
  const s = stored as Partial<GameState>;
  if (s.schemaVersion !== GAME_SCHEMA_VERSION || s.challengeId !== challenge.id || s.fingerprint !== challenge.fingerprint) return null;
  if (!Array.isArray(s.guesses) || s.guesses.length > ROUNDS) return null;
  const seen = new Set<number>([challenge.startCityId]);
  for (const g of s.guesses) {
    const city = typeof g === "number" ? index.get(g) : undefined;
    if (!city || seen.has(city.id) || !isGuessable(city, challenge.region)) return null;
    seen.add(city.id);
  }
  const guesses = s.guesses as number[];
  const valid = ["not-started", "guessing", "round-result", "completed"] as const;
  let status = valid.includes(s.status as (typeof valid)[number]) ? (s.status as GameState["status"]) : "guessing";
  // Repair inconsistent status/guess combinations.
  if (guesses.length === ROUNDS && status !== "round-result") status = "completed";
  if (guesses.length < ROUNDS && status === "completed") status = "guessing";
  if (guesses.length === 0 && status === "round-result") status = "guessing";
  if (guesses.length > 0 && status === "not-started") status = "guessing";
  const startedAt = typeof s.startedAt === "string" ? s.startedAt : status === "not-started" ? null : new Date(0).toISOString();
  return withSnapshot(
    challenge,
    {
      ...createGameState(challenge),
      status,
      guesses,
      startedAt,
      completedAt: status === "completed" ? (typeof s.completedAt === "string" ? s.completedAt : new Date().toISOString()) : null,
    },
    index,
  );
}
