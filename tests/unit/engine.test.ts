import { describe, expect, it } from "vitest";
import {
  GameError,
  continueJourney,
  createGameState,
  currentCity,
  deriveRoundResults,
  reconcileGameState,
  startGame,
  submitGuess,
  summarizeJourney,
} from "@/lib/game/game-engine";
import { generateDailyChallenge } from "@/lib/game/challenge-generator";
import { destinationPoint, haversineDistance } from "@/lib/geography";
import { answerPool, isContiguousUSCity } from "@/lib/data/difficulty";
import type { GameState } from "@/types";
import { loadTestData } from "./helpers";

const { index } = loadTestData();
const challenge = generateDailyChallenge(index, "2027-02-11", "medium");
const pool = answerPool(index, "world", "medium");
const otherCity = (exclude: number[]) => index.cities.find((c) => c.id !== challenge.startCityId && !exclude.includes(c.id))!;

/** Plays a full game by choosing the best available major city each round. */
function playPerfect(): GameState {
  let state = startGame(challenge, createGameState(challenge), index);
  for (let i = 0; i < 5; i++) {
    const from = currentCity(challenge, state, index);
    const ins = challenge.instructions[i]!;
    const best = pool.nearest(destinationPoint(from, ins.bearing, ins.distanceKm), new Set([challenge.startCityId, ...state.guesses]))!;
    state = submitGuess(challenge, state, best.city.id, index);
    state = continueJourney(challenge, state, index);
  }
  return state;
}

describe("game state transitions", () => {
  it("starts in not-started and moves to guessing", () => {
    const s = createGameState(challenge);
    expect(s.status).toBe("not-started");
    expect(s.difficulty).toBe("medium");
    expect(s.region).toBe("world");
    expect(s.variant).toBe(1);
    expect(s.type).toBe("daily");
    expect(s.seed).toBe(challenge.seed);
    expect(s.date).toBe("2027-02-11");
    expect(s.fingerprint).toBe(challenge.fingerprint);
    const started = startGame(challenge, s, index);
    expect(started.status).toBe("guessing");
    expect(started.startedAt).not.toBeNull();
  });

  it("rejects invalid transitions", () => {
    const s = createGameState(challenge);
    expect(() => submitGuess(challenge, s, otherCity([]).id, index)).toThrow(GameError);
    expect(() => continueJourney(challenge, s, index)).toThrow(GameError);
    expect(() => startGame(challenge, startGame(challenge, s, index), index)).toThrow(GameError);
  });

  it("prevents duplicate submissions within a round", () => {
    const s = submitGuess(challenge, startGame(challenge, createGameState(challenge), index), otherCity([]).id, index);
    expect(s.status).toBe("round-result");
    expect(() => submitGuess(challenge, s, otherCity([s.guesses[0]!]).id, index)).toThrow(/round-result/);
  });

  it("prevents reusing the start city or a visited city", () => {
    let s = startGame(challenge, createGameState(challenge), index);
    expect(() => submitGuess(challenge, s, challenge.startCityId, index)).toThrow(/already visited/);
    const city = otherCity([]);
    s = continueJourney(challenge, submitGuess(challenge, s, city.id, index), index);
    expect(() => submitGuess(challenge, s, city.id, index)).toThrow(/already visited/);
  });

  it("rejects unknown cities", () => {
    expect(() => submitGuess(challenge, startGame(challenge, createGameState(challenge), index), -1, index)).toThrow(/not in the dataset/);
  });

  it("keeps the stored snapshot in sync with the guesses", () => {
    let s = startGame(challenge, createGameState(challenge), index);
    expect(s.currentCityId).toBe(challenge.startCityId);
    const city = otherCity([]);
    s = submitGuess(challenge, s, city.id, index);
    expect(s.roundScores).toHaveLength(1);
    expect(s.currentRound).toBe(0);
    expect(s.currentCityId).toBe(challenge.startCityId); // still reviewing round 1
    s = continueJourney(challenge, s, index);
    expect(s.currentRound).toBe(1);
    expect(s.currentCityId).toBe(city.id);
    expect(s.finalScore).toBeNull();
  });

  it("completes after five rounds with a final score", () => {
    const s = playPerfect();
    expect(s.status).toBe("completed");
    expect(s.guesses).toHaveLength(5);
    expect(s.completedAt).not.toBeNull();
    expect(s.finalScore).toBe(s.roundScores.reduce((a, b) => a + b, 0));
    expect(() => submitGuess(challenge, s, otherCity(s.guesses).id, index)).toThrow(GameError);
    expect(() => startGame(challenge, s, index)).toThrow(GameError); // completed games cannot restart
  });
});

describe("round results", () => {
  const state = playPerfect();
  const results = deriveRoundResults(challenge, state.guesses, index);

  it("scores each round against the local target", () => {
    expect(results).toHaveLength(5);
    for (const r of results) {
      expect(r.errorKm).toBeCloseTo(haversineDistance(r.guess, r.localTarget), 6);
      expect(r.score).toBeGreaterThan(0);
      expect(r.score).toBeLessThanOrEqual(1000);
      expect(r.closestCity.id).toBe(r.guess.id);
      expect(pool.get(r.closestCity.id)).toBeDefined();
    }
  });

  it("keeps the intended route independent of the player's guesses", () => {
    const sloppy = [...state.guesses];
    sloppy[0] = otherCity(state.guesses).id;
    deriveRoundResults(challenge, sloppy, index).forEach((r, i) => expect(r.intendedTarget).toEqual(results[i]!.intendedTarget));
  });

  it("summarises the journey and drift", () => {
    const summary = summarizeJourney(challenge, results, index)!;
    expect(summary.totalScore).toBe(results.reduce((s, r) => s + r.score, 0));
    expect(summary.playerRoute).toHaveLength(6);
    expect(summary.intendedRoute).toHaveLength(6);
    expect(summary.driftKm).toBeCloseTo(haversineDistance(summary.finalCity, summary.intendedFinal), 6);
  });
});

describe("reconcileGameState", () => {
  const state = playPerfect();
  it("accepts a valid stored state", () => {
    expect(reconcileGameState(challenge, JSON.parse(JSON.stringify(state)), index)).toEqual(state);
  });
  it("rejects state from another puzzle, schema or generator", () => {
    expect(reconcileGameState(challenge, { ...state, challengeId: "2027-02-11:world:easy:1" }, index)).toBeNull();
    expect(reconcileGameState(challenge, { ...state, schemaVersion: 3 }, index)).toBeNull();
    expect(reconcileGameState(challenge, { ...state, schemaVersion: 1 }, index)).toBeNull();
    expect(reconcileGameState(challenge, { ...state, fingerprint: "v0:123:N300" }, index)).toBeNull();
    expect(reconcileGameState(challenge, "garbage", index)).toBeNull();
    expect(reconcileGameState(challenge, null, index)).toBeNull();
  });
  it("rejects duplicate or unknown guesses", () => {
    expect(reconcileGameState(challenge, { ...state, guesses: [state.guesses[0], state.guesses[0]] }, index)).toBeNull();
    expect(reconcileGameState(challenge, { ...state, guesses: [123456789123] }, index)).toBeNull();
    expect(reconcileGameState(challenge, { ...state, guesses: [challenge.startCityId] }, index)).toBeNull();
  });
  it("recomputes tampered snapshot fields from the guesses", () => {
    const tampered = reconcileGameState(challenge, { ...state, finalScore: 5000, roundScores: [1000, 1000, 1000, 1000, 1000] }, index)!;
    expect(tampered.finalScore).toBe(state.finalScore);
    expect(tampered.roundScores).toEqual(state.roundScores);
  });
  it("repairs inconsistent status", () => {
    expect(reconcileGameState(challenge, { ...state, status: "guessing" }, index)!.status).toBe("completed");
    const partial = reconcileGameState(challenge, { ...state, guesses: state.guesses.slice(0, 2), status: "completed" }, index)!;
    expect(partial.status).toBe("guessing");
    expect(partial.completedAt).toBeNull();
    expect(partial.finalScore).toBeNull();
  });
});

describe("USA mode", () => {
  const usa = generateDailyChallenge(index, "2027-02-11", "hard", "usa");
  const usPool = answerPool(index, "usa", "hard");

  it("starts in the contiguous US and reveals US answers", () => {
    expect(isContiguousUSCity(index.get(usa.startCityId)!)).toBe(true);
    let s = startGame(usa, createGameState(usa), index);
    const from = currentCity(usa, s, index);
    const ins = usa.instructions[0]!;
    const best = usPool.nearest(destinationPoint(from, ins.bearing, ins.distanceKm), new Set([usa.startCityId]))!;
    s = submitGuess(usa, s, best.city.id, index);
    const [r] = deriveRoundResults(usa, s.guesses, index);
    expect(isContiguousUSCity(r!.closestCity)).toBe(true);
  });

  it("rejects guesses outside the contiguous US", () => {
    const s = startGame(usa, createGameState(usa), index);
    const toronto = index.cities.find((c) => c.name === "Toronto")!;
    const honolulu = index.cities.find((c) => c.name === "Honolulu")!;
    expect(() => submitGuess(usa, s, toronto.id, index)).toThrow(/contiguous United States/);
    expect(() => submitGuess(usa, s, honolulu.id, index)).toThrow(GameError);
  });

  it("drops stored games containing out-of-region guesses", () => {
    const s = { ...startGame(usa, createGameState(usa), index), guesses: [index.cities.find((c) => c.name === "Toronto")!.id] };
    expect(reconcileGameState(usa, s, index)).toBeNull();
  });
});
