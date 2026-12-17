import { describe, expect, it } from "vitest";
import { MAX_TOTAL_SCORE, SCORING, errorForScore, ratingFor, scoreRound, solvabilityScore } from "@/lib/game/scoring";
import { REGIONS } from "@/types";

describe("scoreRound", () => {
  it("awards full marks for a perfect guess in either region", () => {
    expect(scoreRound(0, 900, "usa")).toBe(1000);
    expect(scoreRound(0, 900, "world")).toBe(1000);
  });
  it("follows the Gaussian formula with a region-specific falloff", () => {
    expect(SCORING.falloff).toEqual({ world: 1, usa: 2 });
    // 180 km off a 900 km target → normalised error 0.2
    expect(scoreRound(180, 900, "usa")).toBe(923); // exp(-2 · 0.04)
    expect(scoreRound(180, 900, "world")).toBe(961); // exp(-1 · 0.04)
    expect(scoreRound(900, 900, "usa")).toBe(Math.round(1000 * Math.exp(-2)));
    expect(scoreRound(900, 900, "world")).toBe(Math.round(1000 * Math.exp(-1)));
  });
  it("is more forgiving in World than in USA for the same miss", () => {
    for (const [err, dist] of [[100, 800], [400, 800], [1000, 2500], [2500, 2500]] as const) {
      expect(scoreRound(err, dist, "world")).toBeGreaterThan(scoreRound(err, dist, "usa"));
    }
  });
  it("gives partial credit for a medium miss (Chicago for Des Moines)", () => {
    // ≈500 km off a 750 km USA leg: Off course, not Lost.
    expect(scoreRound(500, 750, "usa")).toBe(411);
    expect(ratingFor(scoreRound(500, 750, "usa")).rating).toBe("off-course");
    expect(scoreRound(375, 750, "usa")).toBe(607); // half the leg off → Good
    expect(scoreRound(375, 750, "world")).toBe(779); // same miss in World
    expect(scoreRound(30, 750, "usa")).toBeGreaterThanOrEqual(995);
  });
  it("keeps the generator's solvability measure frozen on the original curve", () => {
    expect(solvabilityScore(180, 900)).toBe(852);
    expect(solvabilityScore(900, 900)).toBe(Math.round(1000 * Math.exp(-4)));
  });
  it("normalises short rounds by at least 300 km", () => {
    for (const r of REGIONS) expect(scoreRound(60, 100, r)).toBe(scoreRound(60, 300, r));
  });
  it("normalises by target distance so long rounds aren't harsher", () => {
    for (const r of REGIONS) expect(scoreRound(500, 5000, r)).toBe(scoreRound(100, 1000, r));
  });
  it("clamps between 0 and 1000 and handles invalid input", () => {
    for (const r of REGIONS) {
      expect(scoreRound(1e9, 300, r)).toBe(0);
      expect(scoreRound(-5, 300, r)).toBe(0);
      expect(scoreRound(Number.NaN, 300, r)).toBe(0);
    }
  });
  it("is monotonically decreasing with error", () => {
    for (const r of REGIONS) {
      let prev = 1001;
      for (let e = 0; e < 3000; e += 50) {
        const s = scoreRound(e, 1500, r);
        expect(s).toBeLessThanOrEqual(prev);
        prev = s;
      }
    }
  });
  it("inverts with errorForScore", () => {
    for (const r of REGIONS) expect(scoreRound(errorForScore(800, 2000, r), 2000, r)).toBe(800);
  });
  it("has a 5,000 point maximum", () => {
    expect(MAX_TOTAL_SCORE).toBe(5000);
  });
});

describe("ratingFor", () => {
  it.each([
    [1000, "exceptional"], [950, "exceptional"], [949, "great"], [800, "great"],
    [799, "good"], [600, "good"], [599, "off-course"], [300, "off-course"], [299, "lost"], [0, "lost"],
  ])("%i → %s", (score, rating) => {
    expect(ratingFor(score).rating).toBe(rating);
  });
});
