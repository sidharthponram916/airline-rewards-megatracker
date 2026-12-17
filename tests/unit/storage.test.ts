import { describe, expect, it } from "vitest";
import { STORAGE_KEY, classicKey, dailyKey, emptyData, gameKey, loadData, migrate, saveData } from "@/lib/storage/game-storage";
import {
  deriveStatistics,
  effectiveStreak,
  emptyStatistics,
  recordGameCompleted,
  recordGameStarted,
  sanitizeStatistics,
} from "@/lib/storage/statistics";
import type { CompletedGameRecord, Difficulty, GameState, GameType, Region } from "@/types";
import { buildShareText } from "@/lib/game/share";

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.get(k) ?? null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

const rec = (date: string, difficulty: Difficulty = "easy", score = 4000, driftKm = 300, region: Region = "world", type?: GameType): CompletedGameRecord => ({
  challengeId: type === "classic" ? `classic:${date}:${difficulty}:${score}` : `${date}:${region}:${difficulty}:1`,
  date, region, difficulty, variant: 1, puzzleNumber: 1, score, driftKm, roundScores: [800, 800, 800, 800, 800], completedAt: `${date}T12:00:00Z`,
  ...(type ? { type } : {}),
});

const daily = (date: string, region: Region = "world", over: Partial<GameState> = {}): GameState => ({
  schemaVersion: 4, challengeId: `${date}:${region}:medium:1`, date, type: "daily", seed: `compass:v3:${date}:${region}:medium:1`, region, difficulty: "medium", variant: 1,
  fingerprint: "v3:1:N300", status: "guessing", guesses: [], currentRound: 0, roundScores: [], currentCityId: 1, finalScore: null,
  startedAt: `${date}T08:00:00Z`, completedAt: null, ...over,
});

const classic = (region: Region = "world", over: Partial<GameState> = {}): GameState => ({
  ...daily("2027-01-01", region), type: "classic", seed: "compass:v3:classic:abc123", challengeId: "classic:compass:v3:classic:abc123", difficulty: "hard", ...over,
});

describe("streaks (UTC days with at least one completed Daily)", () => {
  it("increments on consecutive UTC days", () => {
    let s = emptyStatistics();
    for (const d of ["2027-01-01", "2027-01-02", "2027-01-03"]) s = recordGameCompleted(s, rec(d), d);
    expect(s.currentStreak).toBe(3);
    expect(s.longestStreak).toBe(3);
  });
  it("counts several games on one day as one streak day", () => {
    let s = emptyStatistics();
    s = recordGameCompleted(s, rec("2027-01-01", "easy"), "2027-01-01");
    s = recordGameCompleted(s, rec("2027-01-01", "medium"), "2027-01-01");
    s = recordGameCompleted(s, rec("2027-01-01", "hard"), "2027-01-01");
    expect(s.currentStreak).toBe(1);
    expect(s.gamesCompleted).toBe(3);
  });
  it("resets after a missed day but keeps the longest streak", () => {
    let s = emptyStatistics();
    for (const d of ["2027-01-01", "2027-01-02", "2027-01-04"]) s = recordGameCompleted(s, rec(d), d);
    expect(s.currentStreak).toBe(1);
    expect(s.longestStreak).toBe(2);
  });
  it("ignores duplicate completions of the same challenge", () => {
    let s = recordGameCompleted(emptyStatistics(), rec("2027-01-01"), "2027-01-01");
    s = recordGameCompleted(s, rec("2027-01-01", "easy", 5000), "2027-01-01");
    expect(s.gamesCompleted).toBe(1);
    expect(s.history[0]!.score).toBe(4000);
  });
  it("lapses when a full day is missed", () => {
    const s = recordGameCompleted(emptyStatistics(), rec("2027-01-01"), "2027-01-01");
    expect(effectiveStreak(s, "2027-01-02")).toBe(1);
    expect(effectiveStreak(s, "2027-01-03")).toBe(0);
  });
  it("ignores Classic games", () => {
    let s = recordGameCompleted(emptyStatistics(), rec("2027-01-01"), "2027-01-01");
    s = recordGameCompleted(s, rec("2027-01-02", "hard", 4000, 0, "world", "classic"), "2027-01-02");
    s = recordGameCompleted(s, rec("2027-01-03", "easy", 4100, 0, "world", "classic"), "2027-01-03");
    expect(s.gamesCompleted).toBe(3);
    expect(s.currentStreak).toBe(1);
    expect(s.lastCompletedDate).toBe("2027-01-01");
    expect(effectiveStreak(s, "2027-01-03")).toBe(0);
  });
  it("handles year boundaries in UTC", () => {
    let s = recordGameCompleted(emptyStatistics(), rec("2027-12-31"), "2027-12-31");
    s = recordGameCompleted(s, rec("2028-01-01"), "2028-01-01");
    expect(s.currentStreak).toBe(2);
  });
});

describe("derived statistics", () => {
  it("computes averages, best and distribution, optionally per difficulty", () => {
    let s = recordGameStarted(emptyStatistics());
    s = recordGameCompleted(s, rec("2027-01-01", "easy", 4200, 100), "2027-01-01");
    s = recordGameCompleted(s, rec("2027-01-02", "hard", 3000, 500, "usa"), "2027-01-02");
    s = recordGameCompleted(s, rec("2027-01-03", "easy", 5000, 0), "2027-01-03");
    const all = deriveStatistics(s);
    expect(all.averageScore).toBe(4067);
    expect(all.highestScore).toBe(5000);
    expect(all.averageDriftKm).toBe(200);
    expect(all.distribution[9]!.count).toBe(1);
    expect(deriveStatistics(s, { difficulty: "hard" }).averageScore).toBe(3000);
    expect(deriveStatistics(s, { difficulty: "medium" }).averageScore).toBeNull();
    expect(deriveStatistics(s, { region: "usa" }).averageScore).toBe(3000);
    expect(deriveStatistics(s, { region: "world", difficulty: "easy" }).averageScore).toBe(4600);
  });
  it("filters by game type (records without a type count as Daily)", () => {
    let s = recordGameCompleted(emptyStatistics(), rec("2027-01-01", "easy", 4000), "2027-01-01");
    s = recordGameCompleted(s, rec("2027-01-01", "hard", 2000, 0, "world", "classic"), "2027-01-01");
    expect(deriveStatistics(s, { type: "daily" }).averageScore).toBe(4000);
    expect(deriveStatistics(s, { type: "classic" }).averageScore).toBe(2000);
    expect(deriveStatistics(s, { type: "classic", difficulty: "hard" }).highestScore).toBe(2000);
  });
});

describe("game keys", () => {
  it("keys one Daily per region per date and one Classic per region", () => {
    expect(gameKey(daily("2027-01-01", "usa"))).toBe(dailyKey("2027-01-01", "usa"));
    expect(dailyKey("2027-01-01", "usa")).toBe("2027-01-01#daily:usa");
    expect(gameKey(classic("usa"))).toBe(classicKey("usa"));
    expect(classicKey("world")).toBe("classic#world");
  });
});

describe("storage serialization and recovery", () => {
  it("round-trips data", () => {
    const store = new MemoryStorage();
    const data = emptyData();
    data.settings.unit = "mi";
    for (const g of [daily("2027-01-01", "usa"), daily("2027-01-01", "world"), classic("world")]) data.games[gameKey(g)] = g;
    saveData(data, store);
    expect(loadData(store)).toEqual(data);
  });

  it("recovers from corrupted JSON and keeps a backup", () => {
    const store = new MemoryStorage();
    store.setItem(STORAGE_KEY, "{not json");
    expect(loadData(store)).toEqual(emptyData());
    expect(store.getItem("compass:data:corrupt-backup")).toBe("{not json");
  });

  it("resets data from an unknown future schema", () => {
    expect(migrate({ schemaVersion: 999, settings: { unit: "mi" } })).toEqual(emptyData());
  });

  it("migrates v1 data: keeps settings and daily stats, drops old games and practice", () => {
    const v1 = {
      schemaVersion: 1,
      settings: { unit: "mi", theme: "dark" },
      dailyGames: { "2026-12-05": { challengeId: "2026-12-05", guesses: [1] } },
      practice: { session: { seed: "abc", date: "2026-12-05" }, game: null },
      stats: {
        daily: { gamesPlayed: 3, gamesCompleted: 2, currentStreak: 2, longestStreak: 2, lastCompletedDate: "2026-12-05", history: [{ challengeId: "2026-12-05", puzzleNumber: 0, score: 3000, driftKm: 10, roundScores: [], completedAt: "x" }] },
        practice: { gamesPlayed: 9 },
      },
    };
    const data = migrate(v1);
    expect(data.schemaVersion).toBe(4);
    expect(data.settings).toEqual({ unit: "mi", theme: "dark" });
    expect(data.games).toEqual({});
    expect(data.stats.gamesPlayed).toBe(3);
    expect(data.stats.currentStreak).toBe(2);
    expect(data.stats.history).toHaveLength(1);
  });

  it("migrates v2 data: keeps settings and stats, drops per-difficulty games", () => {
    const data = migrate({
      schemaVersion: 2,
      settings: { unit: "mi", theme: "light" },
      games: { "2026-12-05:easy": { challengeId: "2026-12-05:easy", guesses: [1], fingerprint: "v1:1" } },
      stats: { gamesPlayed: 2, gamesCompleted: 1, currentStreak: 1, longestStreak: 4, lastCompletedDate: "2026-12-05", history: [rec("2026-12-05")] },
    });
    expect(data.schemaVersion).toBe(4);
    expect(data.settings).toEqual({ unit: "mi", theme: "light" });
    expect(data.games).toEqual({});
    expect(data.stats.longestStreak).toBe(4);
    expect(data.stats.history).toHaveLength(1);
  });

  it("migrates v3 data: keeps settings and stats, drops slot-numbered games", () => {
    const data = migrate({
      schemaVersion: 3,
      settings: { unit: "mi", theme: "dark" },
      games: { "2027-01-01#1": { ...daily("2027-01-01"), slot: 1 } },
      stats: { gamesPlayed: 3, gamesCompleted: 3, currentStreak: 2, longestStreak: 5, lastCompletedDate: "2027-01-01", history: [rec("2027-01-01")] },
    });
    expect(data.schemaVersion).toBe(4);
    expect(data.settings).toEqual({ unit: "mi", theme: "dark" });
    expect(data.games).toEqual({});
    expect(data.stats.longestStreak).toBe(5);
    expect(data.stats.history).toHaveLength(1);
  });

  it("sanitises malformed fields", () => {
    const data = migrate({
      schemaVersion: 4,
      settings: { unit: "parsecs", theme: "dark" },
      games: {
        "2027-01-01#daily:world": daily("2027-01-01"),
        "classic#usa": classic("usa"),
        bogus: daily("2027-01-01"),
        "2027-01-02#daily:world": { nope: true },
        "2027-01-03#daily:usa": daily("2027-01-03", "world"),
        "classic#world": classic("usa"),
        "2027-01-04#daily:world": daily("2027-01-04", "world", { region: "mars" as never }),
        "2027-01-05#daily:world": daily("2027-01-05", "world", { type: "party" }),
      },
      stats: { gamesPlayed: -4, currentStreak: "lots", history: [rec("2027-01-01"), { bad: 1 }] },
    });
    expect(data.settings).toEqual({ unit: "km", theme: "dark" });
    expect(Object.keys(data.games)).toEqual(["2027-01-01#daily:world", "classic#usa"]);
    expect(data.stats.history).toHaveLength(1);
    expect(data.stats.gamesPlayed).toBe(1);
    expect(data.stats.currentStreak).toBe(0);
  });

  it("sanitizeStatistics tolerates garbage", () => {
    expect(sanitizeStatistics(42)).toEqual(emptyStatistics());
  });

  it("prunes Daily games older than the last 14 days and keeps Classic games", () => {
    const store = new MemoryStorage();
    const data = emptyData();
    for (let d = 1; d <= 20; d++) {
      const date = `2027-01-${String(d).padStart(2, "0")}`;
      for (const region of ["usa", "world"] as const) data.games[dailyKey(date, region)] = daily(date, region);
    }
    data.games[classicKey("usa")] = classic("usa");
    saveData(data, store);
    const kept = Object.keys(loadData(store).games);
    expect(kept).toHaveLength(29);
    expect(kept).toContain("classic#usa");
    expect(kept).not.toContain("2027-01-06#daily:usa");
  });
});

describe("share text", () => {
  const results = [980, 850, 650, 400, 100].map((score) => ({ score })) as never[];
  it("is spoiler-free and includes the mode, score, emoji, drift and streak", () => {
    const text = buildShareText({ type: "daily", region: "usa", difficulty: "medium", puzzleNumber: 42, results, driftKm: 342.4, streak: 7, unit: "km", siteUrl: "compass.test" });
    expect(text).toBe(["🧭 Compass #042 · USA · Daily", "", "2,980 / 5,000", "🟩🟩🟨🟧🟥", "", "Final drift: 342 km", "🔥 7-day streak", "", "compass.test"].join("\n"));
  });
  it("labels Classic games without a puzzle number or streak", () => {
    const text = buildShareText({ type: "classic", region: "world", difficulty: "hard", puzzleNumber: 42, results, driftKm: 1, streak: 7, unit: "km", siteUrl: "x" });
    expect(text.split("\n")[0]).toBe("🧭 Compass · World · Classic · Hard");
    expect(text).not.toContain("streak");
  });
});
