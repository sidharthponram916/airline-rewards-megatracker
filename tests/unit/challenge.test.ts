import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GENERATION,
  GENERATOR_VERSION,
  challengeSeed,
  roundConfigsFor,
  generateChallenge,
  generateDailyChallenge,
} from "@/lib/game/challenge-generator";
import { createRandom } from "@/lib/game/seeded-random";
import { addDays, puzzleNumberFor } from "@/lib/game/dates";
import { intendedRoute } from "@/lib/game/game-engine";
import { solvabilityScore as scoreRound } from "@/lib/game/scoring";
import { CityIndex, compassPointsFor, destinationPoint } from "@/lib/geography";
import { MIN_ANSWER_POPULATION, MODE_EXAMPLES, answerPool, isContiguousUSCity, startCityTiers } from "@/lib/data/difficulty";
import { inContiguousUS } from "@/lib/data/us-outline";
import { DIFFICULTIES, REGIONS } from "@/types";
import { loadTestData } from "./helpers";

const { index, cities } = loadTestData();
const MODES = REGIONS.flatMap((region) => DIFFICULTIES.map((difficulty) => ({ region, difficulty })));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("seeded random", () => {
  it("is deterministic per seed and differs between seeds", () => {
    const seqA = Array.from({ length: 5 }, createRandom("x"));
    expect(Array.from({ length: 5 }, createRandom("x"))).toEqual(seqA);
    expect(Array.from({ length: 5 }, createRandom("y"))).not.toEqual(seqA);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("daily challenge determinism", () => {
  it("derives the seed only from UTC date, region, difficulty, variant and generator version", () => {
    expect(challengeSeed("2027-03-14", "usa", "hard", 2)).toBe(`compass:v${GENERATOR_VERSION}:2027-03-14:usa:hard:2`);
    expect(challengeSeed("2027-03-14", "world", "easy")).toBe("compass:v3:2027-03-14:world:easy:1");
  });

  it("is identical for the same date and mode", () => {
    for (const { region, difficulty } of MODES) {
      expect(generateDailyChallenge(index, "2027-03-14", difficulty, region)).toEqual(generateDailyChallenge(index, "2027-03-14", difficulty, region));
    }
  });

  it("gives each variant of a mode its own puzzle", () => {
    const ids = [1, 2, 3].map((v) => generateDailyChallenge(index, "2027-03-14", "easy", "world", v));
    expect(new Set(ids.map((c) => c.fingerprint)).size).toBe(3);
    expect(ids.map((c) => c.id)).toEqual(["2027-03-14:world:easy:1", "2027-03-14:world:easy:2", "2027-03-14:world:easy:3"]);
  });

  it("never calls Math.random", () => {
    const spy = vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random used in generation");
    });
    for (const { region, difficulty } of MODES) expect(() => generateDailyChallenge(index, "2027-08-09", difficulty, region)).not.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not depend on the order cities are loaded in", () => {
    const reversed = new CityIndex([...cities].reverse());
    for (const { region, difficulty } of MODES) {
      const a = generateDailyChallenge(index, "2027-05-20", difficulty, region);
      const b = generateDailyChallenge(reversed, "2027-05-20", difficulty, region);
      expect(b.startCityId).toBe(a.startCityId);
      expect(b.instructions).toEqual(a.instructions);
    }
  });

  it("gives each difficulty its own puzzle", () => {
    const [e, m, h] = DIFFICULTIES.map((d) => generateDailyChallenge(index, "2027-03-14", d));
    expect(new Set([e!.startCityId, m!.startCityId, h!.startCityId]).size).toBe(3);
    expect([e!.id, m!.id, h!.id]).toEqual(["2027-03-14:world:easy:1", "2027-03-14:world:medium:1", "2027-03-14:world:hard:1"]);
  });

  it("varies from day to day", () => {
    const starts = new Set(Array.from({ length: 30 }, (_, i) => generateDailyChallenge(index, addDays("2027-01-01", i), "medium").startCityId));
    expect(starts.size).toBeGreaterThan(20);
  });

  it("numbers puzzles from the epoch and resets at UTC midnight", () => {
    expect(puzzleNumberFor("2027-01-01")).toBe(1);
    expect(puzzleNumberFor("2027-02-11")).toBe(42);
    expect(puzzleNumberFor("2026-12-31")).toBe(0);
    const c = generateDailyChallenge(index, "2027-01-01", "easy");
    expect(c.puzzleNumber).toBe(1);
    expect(c.resetsAt).toBe("2027-01-02T00:00:00.000Z");
  });

  it("fingerprints the puzzle", () => {
    const c = generateDailyChallenge(index, "2027-06-01", "easy");
    expect(c.fingerprint).toContain(String(c.startCityId));
    expect(c.fingerprint).not.toBe(generateDailyChallenge(index, "2027-06-02", "easy").fingerprint);
  });

  it("follows the round progression for every mode", () => {
    for (const { region, difficulty } of MODES) {
      const c = generateDailyChallenge(index, "2027-06-01", difficulty, region);
      expect(c.instructions).toHaveLength(5);
      c.instructions.forEach((ins, i) => {
        const cfg = roundConfigsFor(region)[i]!;
        expect(ins.round).toBe(i + 1);
        expect(ins.distanceKm).toBeGreaterThanOrEqual(cfg.minDistanceKm);
        expect(ins.distanceKm).toBeLessThanOrEqual(cfg.maxDistanceKm);
        expect(ins.distanceKm % cfg.distanceStepKm).toBe(0);
        expect(compassPointsFor(cfg.precision)).toContain(ins.direction);
      });
    }
  });

  it("accepts a custom seed (future modes) without touching the daily puzzle", () => {
    const custom = generateChallenge({ index, difficulty: "easy", date: "2027-06-01", seed: "something-else" });
    expect(custom.fingerprint).not.toBe(generateDailyChallenge(index, "2027-06-01", "easy").fingerprint);
  });
});

describe("starting-city difficulty tiers", () => {
  const tiers = startCityTiers(index);
  const names = (list: typeof tiers.easy) => new Set(list.map((c) => `${c.name}, ${c.countryCode}`));
  const easy = names(tiers.easy);
  const medium = names(tiers.medium);
  const hard = names(tiers.hard);

  it("resolves every curated city", () => {
    expect(tiers.unresolved).toEqual([]);
  });
  it("shows only real examples in the mode picker", () => {
    for (const region of REGIONS) {
      const t = startCityTiers(index, region);
      for (const d of DIFFICULTIES)
        for (const name of MODE_EXAMPLES[region][d]) {
          const full = name === "New York" ? "New York City" : name;
          expect(t[d].some((c) => c.name === full), `${region}/${d}: ${name}`).toBe(true);
        }
    }
  });
  it("places the example cities in their tiers", () => {
    for (const c of ["London, GB", "Paris, FR", "Tokyo, JP", "New York City, US", "Dubai, AE"]) expect(easy.has(c), c).toBe(true);
    for (const c of ["Porto, PT", "Calgary, CA", "Stuttgart, DE", "Busan, KR", "Valencia, ES"]) expect(medium.has(c), c).toBe(true);
    for (const c of ["Brno, CZ", "Oulu, FI", "Tartu, EE", "Plovdiv, BG", "Windhoek, NA"]) expect(hard.has(c), c).toBe(true);
  });
  it("keeps tiers disjoint and reasonably sized", () => {
    for (const c of easy) expect(medium.has(c) || hard.has(c), c).toBe(false);
    for (const c of medium) expect(hard.has(c), c).toBe(false);
    expect(tiers.easy.length).toBeGreaterThanOrEqual(50);
    expect(tiers.medium.length).toBeGreaterThanOrEqual(150);
    expect(tiers.hard.length).toBeGreaterThanOrEqual(250);
  });
  it("keeps Hard approachable: real cities, not villages or boroughs", () => {
    for (const c of tiers.hard) expect(c.population >= 75_000 || c.isCapital, c.name).toBe(true);
    expect(hard.has("Queens, US")).toBe(false);
  });
  it("starts each mode in its own tier", () => {
    for (const { region, difficulty } of MODES) {
      const pool = new Set(startCityTiers(index, region)[difficulty].map((c) => c.id));
      for (let i = 0; i < 40; i++) expect(pool.has(generateDailyChallenge(index, addDays("2027-01-01", i), difficulty, region).startCityId)).toBe(true);
    }
  });
  it("classifies USA starting cities", () => {
    const us = startCityTiers(index, "usa");
    expect(us.unresolved).toEqual([]);
    const has = (d: "easy" | "medium" | "hard", n: string) => us[d].some((c) => c.name === n);
    expect(has("easy", "Chicago")).toBe(true);
    expect(has("medium", "Sacramento")).toBe(true);
    expect(has("hard", "Spokane")).toBe(true);
    for (const d of DIFFICULTIES) for (const c of us[d]) expect(isContiguousUSCity(c), c.name).toBe(true);
  });
});

describe("answer pools", () => {
  it("are every 10,000+ city in the region, for every difficulty", () => {
    for (const region of REGIONS) {
      const sizes = DIFFICULTIES.map((d) => answerPool(index, region, d).cities.length);
      expect(new Set(sizes).size).toBe(1);
      for (const c of answerPool(index, region, "easy").cities) expect(c.population, c.name).toBeGreaterThanOrEqual(MIN_ANSWER_POPULATION);
    }
    expect(answerPool(index, "world", "easy").cities.length).toBeGreaterThan(11_000);
    expect(answerPool(index, "usa", "easy").cities.length).toBeGreaterThan(800);
  });
  it("keeps USA pools inside the contiguous US", () => {
    for (const d of DIFFICULTIES) for (const c of answerPool(index, "usa", d).cities) expect(isContiguousUSCity(c), c.name).toBe(true);
    expect(isContiguousUSCity(cities.find((c) => c.name === "Honolulu")!)).toBe(false);
    expect(isContiguousUSCity(cities.find((c) => c.name === "Anchorage")!)).toBe(false);
  });
});

describe("USA outline", () => {
  it("contains interior points and excludes neighbours and oceans", () => {
    for (const [lat, lon] of [[39.74, -104.99], [41.88, -87.63], [32.78, -96.8], [44.98, -93.27], [35.15, -90.05]] as const) expect(inContiguousUS({ lat, lon })).toBe(true);
    for (const [lat, lon] of [[45.5, -73.57], [19.43, -99.13], [30, -140], [30, -60], [61.2, -149.9], [52, -100], [25.8, -100.3]] as const) expect(inContiguousUS({ lat, lon })).toBe(false);
  });
});

describe("challenge solvability across many dates", () => {
  const DAYS = 365;
  for (const { region, difficulty } of MODES) {
    describe(`${region} / ${difficulty}`, () => {
      const pool = answerPool(index, region, difficulty);
      const challenges = Array.from({ length: DAYS }, (_, i) => generateDailyChallenge(index, addDays("2027-01-01", i), difficulty, region));

      it("keeps every intended target in bounds with a pool city nearby", () => {
        let worst = 1000;
        for (const c of challenges) {
          const route = intendedRoute(c, index);
          c.instructions.forEach((ins, i) => {
            const target = route[i + 1]!;
            expect(target.lat).toBeGreaterThanOrEqual(GENERATION.minTargetLat);
            expect(target.lat).toBeLessThanOrEqual(GENERATION.maxTargetLat);
            if (region === "usa") expect(inContiguousUS(target)).toBe(true);
            const best = pool.nearest(target, new Set([c.startCityId]))!;
            worst = Math.min(worst, scoreRound(best.distanceKm, ins.distanceKm));
          });
        }
        expect(worst).toBeGreaterThanOrEqual(GENERATION.fallbackIntendedMinScore - 1);
      });

      it("keeps a perfect player above 4,000 on almost every day", () => {
        const totals = challenges.map((c) => {
          let from = index.get(c.startCityId)!;
          const visited = new Set([from.id]);
          let total = 0;
          for (const ins of c.instructions) {
            const best = pool.nearest(destinationPoint(from, ins.bearing, ins.distanceKm), visited)!;
            total += scoreRound(best.distanceKm, ins.distanceKm);
            visited.add(best.city.id);
            from = best.city;
          }
          return total;
        });
        expect(totals.filter((t) => t < 4000).length / totals.length).toBeLessThan(0.02);
        expect(totals.reduce((a, b) => a + b, 0) / totals.length).toBeGreaterThan(4500);
      });

      it("rarely strands a mediocre player (4th-best pool city each round)", () => {
        let stranded = 0;
        for (const c of challenges) {
          let from = index.get(c.startCityId)!;
          const visited = new Set([from.id]);
          for (const ins of c.instructions) {
            const target = destinationPoint(from, ins.bearing, ins.distanceKm);
            if (scoreRound(pool.nearest(target, visited)!.distanceKm, ins.distanceKm) < 300) stranded++;
            const pick = pool.kNearest(target, 4, visited).at(-1)!;
            visited.add(pick.city.id);
            from = pick.city;
          }
        }
        // The small USA Easy pool (≈60 cities) is the strictest case; real players may also pick any US city.
        expect(stranded / (challenges.length * 5)).toBeLessThan(region === "usa" && difficulty === "easy" ? 0.04 : 0.02);
      });

      it("spreads starts across the tier", () => {
        const starts = new Set(challenges.map((c) => c.startCityId));
        expect(starts.size).toBeGreaterThanOrEqual(Math.min(20, startCityTiers(index, region)[difficulty].length * 0.6));
      });
    });
  }
});
