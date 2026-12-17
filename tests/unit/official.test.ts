import { describe, expect, it } from "vitest";
import { DAILY_DIFFICULTY, classicChallenge, generateDailyChallenge, newClassicSeed, officialDailyChallenge } from "@/lib/game/challenge-generator";
import { currentCity, deriveRoundResults } from "@/lib/game/game-engine";
import { inContiguousUS } from "@/lib/data/us-outline";
import { answerPool } from "@/lib/data/difficulty";
import { destinationPoint } from "@/lib/geography";
import { scoreDailySubmission } from "@/lib/official/score-daily";
import { scoreRound } from "@/lib/game/scoring";
import { createRandom } from "@/lib/game/seeded-random";
import type { Challenge, Region } from "@/types";
import { loadTestData } from "./helpers";

const { index } = loadTestData();
const DATE = "2027-03-14";
const NOW = new Date(`${DATE}T15:00:00Z`);

/** Plays a challenge picking the nearest unvisited answer-pool city each round. */
function bestGuesses(challenge: Challenge): number[] {
  const pool = answerPool(index, challenge.region, challenge.difficulty);
  const guesses: number[] = [];
  for (const ins of challenge.instructions) {
    const from = currentCity(challenge, { status: "guessing", guesses } as never, index);
    const pick = pool.nearest(destinationPoint(from, ins.bearing, ins.distanceKm), new Set([challenge.startCityId, ...guesses]))!;
    guesses.push(pick.city.id);
  }
  return guesses;
}

describe("official Daily Challenge", () => {
  it("is one puzzle per region per day, reproducible from (date, region) alone", () => {
    for (const region of ["usa", "world"] as Region[]) {
      const a = officialDailyChallenge(index, DATE, region);
      expect(a).toEqual(generateDailyChallenge(index, DATE, DAILY_DIFFICULTY, region, 1));
      expect(a.type).toBe("daily");
      expect(a.region).toBe(region);
    }
    expect(officialDailyChallenge(index, DATE, "usa").fingerprint).not.toBe(officialDailyChallenge(index, DATE, "world").fingerprint);
  });
});

describe("Classic", () => {
  it("generates random, seed-reproducible puzzles identified by their seed", () => {
    const seed = newClassicSeed(createRandom("t"));
    expect(seed).toMatch(/^compass:v\d+:classic:[a-z0-9]{12}$/);
    const a = classicChallenge(index, "usa", "hard", seed, DATE);
    expect(a.type).toBe("classic");
    expect(a.id).toBe(`classic:${seed}`);
    expect(classicChallenge(index, "usa", "hard", seed, "2027-09-09").fingerprint).toBe(a.fingerprint);
    expect(classicChallenge(index, "usa", "hard", newClassicSeed(createRandom("u")), DATE).fingerprint).not.toBe(a.fingerprint);
  });
  it("keeps USA Classic targets inside the contiguous US", () => {
    const rng = createRandom("classic-usa");
    for (let i = 0; i < 40; i++) {
      const c = classicChallenge(index, "usa", "medium", newClassicSeed(rng), DATE);
      let pos = index.get(c.startCityId)!;
      for (const ins of c.instructions) {
        const t = destinationPoint(pos, ins.bearing, ins.distanceKm);
        expect(inContiguousUS(t)).toBe(true);
        pos = { ...pos, ...t };
      }
    }
  });
});

describe("authoritative Daily scoring", () => {
  const challenge = officialDailyChallenge(index, DATE, "usa");
  const guesses = bestGuesses(challenge);
  const body = { date: DATE, region: "usa", guesses, fingerprint: challenge.fingerprint };

  it("scores valid guesses exactly as the game does", () => {
    const res = scoreDailySubmission(index, body, NOW);
    if ("error" in res) throw new Error(res.message);
    const expected = deriveRoundResults(challenge, guesses, index).map((r) => r.score);
    expect(res.roundScores).toEqual(expected);
    expect(res.total).toBe(expected.reduce((a, b) => a + b, 0));
    expect(res.total).toBeGreaterThan(3500);
    expect(res).toMatchObject({ date: DATE, region: "usa", guesses });
  });

  it("applies each region's own scoring curve (shared by game and server)", () => {
    for (const region of ["usa", "world"] as Region[]) {
      const c = officialDailyChallenge(index, DATE, region);
      const g = bestGuesses(c);
      const results = deriveRoundResults(c, g, index);
      for (const r of results) expect(r.score).toBe(scoreRound(r.errorKm, r.requestedDistanceKm, region));
      const server = scoreDailySubmission(index, { date: DATE, region, guesses: g, fingerprint: c.fingerprint }, NOW);
      if ("error" in server) throw new Error(server.message);
      expect(server.roundScores).toEqual(results.map((r) => r.score));
    }
  });

  it("accepts the day after (a game that spanned midnight) but not later or earlier", () => {
    expect(scoreDailySubmission(index, body, new Date("2027-03-15T01:00:00Z"))).not.toHaveProperty("error");
    expect(scoreDailySubmission(index, body, new Date("2027-03-16T01:00:00Z"))).toMatchObject({ error: "date-closed" });
    expect(scoreDailySubmission(index, body, new Date("2027-03-13T23:00:00Z"))).toMatchObject({ error: "date-closed" });
  });

  it("rejects malformed requests", () => {
    for (const bad of [
      null,
      { ...body, date: "2027-02-30" },
      { ...body, region: "mars" },
      { ...body, guesses: guesses.slice(0, 4) },
      { ...body, guesses: [...guesses.slice(0, 4), 1.5] },
      { ...body, guesses: [...guesses.slice(0, 4), "7"] },
      { ...body, fingerprint: 7 },
    ]) {
      expect(scoreDailySubmission(index, bad, NOW)).toMatchObject({ error: "invalid-request" });
    }
  });

  it("rejects a puzzle that doesn't match the official one", () => {
    expect(scoreDailySubmission(index, { ...body, fingerprint: "v0:1:N100" }, NOW)).toMatchObject({ error: "stale-puzzle" });
  });

  it("rejects repeated, unknown and out-of-region cities", () => {
    const toronto = index.cities.find((c) => c.name === "Toronto")!;
    for (const g of [
      [guesses[0]!, guesses[0]!, ...guesses.slice(2)],
      [challenge.startCityId, ...guesses.slice(1)],
      [999_999_999, ...guesses.slice(1)],
      [toronto.id, ...guesses.slice(1)],
    ]) {
      expect(scoreDailySubmission(index, { ...body, guesses: g }, NOW)).toMatchObject({ error: "invalid-guesses" });
    }
  });
});
