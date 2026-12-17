import type { GameState, Region, Settings, Statistics } from "@/types";
import { emptyStatistics, sanitizeStatistics } from "./statistics";

export const STORAGE_KEY = "compass:data";
export const STORAGE_SCHEMA_VERSION = 4;
const BACKUP_KEY = "compass:data:corrupt-backup";

/**
 * Everything Compass persists, in one versioned document.
 *
 * Storage holds *user progress only*. Daily puzzles are never stored — they are regenerated from
 * (UTC date, region, generator version). A Classic game stores only its random seed.
 */
export interface StoredData {
  schemaVersion: number;
  settings: Settings;
  /**
   * Games keyed by `${date}#daily:${region}` (one official Daily per region per day, pruned to
   * recent days) and `classic#${region}` (the current Classic game per region).
   */
  games: Record<string, GameState>;
  stats: Statistics;
}

export const DEFAULT_SETTINGS: Settings = { unit: "km", theme: "system" };
const KEEP_DAYS = 14;

export function emptyData(): StoredData {
  return { schemaVersion: STORAGE_SCHEMA_VERSION, settings: { ...DEFAULT_SETTINGS }, games: {}, stats: emptyStatistics() };
}

export function dailyKey(date: string, region: Region): string {
  return `${date}#daily:${region}`;
}

export function classicKey(region: Region): string {
  return `classic#${region}`;
}

export function gameKey(game: Pick<GameState, "type" | "date" | "region">): string {
  return game.type === "daily" ? dailyKey(game.date, game.region) : classicKey(game.region);
}

function sanitizeSettings(value: unknown): Settings {
  const v = (value && typeof value === "object" ? value : {}) as Partial<Settings>;
  return {
    unit: v.unit === "mi" ? "mi" : "km",
    theme: v.theme === "light" || v.theme === "dark" ? v.theme : "system",
  };
}

const DATED_KEY = /^\d{4}-\d{2}-\d{2}#/;

function isGameStateLike(key: string, v: unknown): v is GameState {
  if (!v || typeof v !== "object") return false;
  const g = v as GameState;
  return (
    (g.type === "daily" || g.type === "classic") &&
    (g.region === "world" || g.region === "usa") &&
    typeof g.date === "string" &&
    key === gameKey(g) &&
    typeof g.challengeId === "string" &&
    g.challengeId.startsWith(g.type === "daily" ? `${g.date}:` : "classic:") &&
    typeof g.seed === "string" &&
    (g.difficulty === "easy" || g.difficulty === "medium" || g.difficulty === "hard") &&
    typeof g.variant === "number" &&
    Array.isArray(g.guesses) &&
    typeof g.fingerprint === "string"
  );
}

/**
 * Migrates and sanitises any stored payload into the current schema. Unknown or malformed parts
 * fall back to defaults rather than throwing. Game states are further validated against their
 * regenerated challenge (fingerprint, guesses) by the engine when loaded.
 *
 *  v1 → v3: settings and daily statistics carry over. v1 games (one daily puzzle, no
 *  difficulties) and practice data are dropped — those puzzles no longer exist.
 *  v2 → v3: settings and statistics carry over (old records count as World games). v2 games
 *  (one per difficulty) are dropped: generator v2 builds different puzzles, so they could not be
 *  resumed anyway.
 *  v3 → v4: settings and statistics carry over. v3 games (three numbered slots a day) are dropped;
 *  games are now one Daily per region plus a Classic game per region.
 */
export function migrate(value: unknown): StoredData {
  if (!value || typeof value !== "object") return emptyData();
  const v = value as Record<string, unknown>;
  const version = v.schemaVersion;
  if (typeof version !== "number" || version < 1 || version > STORAGE_SCHEMA_VERSION) return emptyData();

  if (version === 1) {
    const stats = (v.stats as { daily?: unknown } | undefined)?.daily;
    return { schemaVersion: STORAGE_SCHEMA_VERSION, settings: sanitizeSettings(v.settings), games: {}, stats: sanitizeStatistics(stats) };
  }

  if (version === 2 || version === 3) {
    return { schemaVersion: STORAGE_SCHEMA_VERSION, settings: sanitizeSettings(v.settings), games: {}, stats: sanitizeStatistics(v.stats) };
  }

  const games: Record<string, GameState> = {};
  if (v.games && typeof v.games === "object") {
    for (const [k, g] of Object.entries(v.games as Record<string, unknown>)) if (isGameStateLike(k, g)) games[k] = g;
  }
  return { schemaVersion: STORAGE_SCHEMA_VERSION, settings: sanitizeSettings(v.settings), games, stats: sanitizeStatistics(v.stats) };
}

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // e.g. disabled storage / privacy mode
  }
}

/** True when LocalStorage can actually be written (false in some privacy modes). */
export function storageAvailable(store: Storage | null = storage()): boolean {
  if (!store) return false;
  try {
    store.setItem("compass:probe", "1");
    store.removeItem("compass:probe");
    return true;
  } catch {
    return false;
  }
}

export function loadData(store: Storage | null = storage()): StoredData {
  if (!store) return emptyData();
  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return emptyData();
  }
  if (!raw) return emptyData();
  try {
    return migrate(JSON.parse(raw));
  } catch {
    try {
      store.setItem(BACKUP_KEY, raw);
    } catch {
      /* ignore quota errors */
    }
    return emptyData();
  }
}

/** Keeps Daily games from the most recent `keepDays` dates; Classic games are always kept. */
export function pruneGames(games: Record<string, GameState>, keepDays = KEEP_DAYS): Record<string, GameState> {
  const dated = Object.keys(games).filter((k) => DATED_KEY.test(k));
  const dates = [...new Set(dated.map((k) => k.slice(0, 10)))].sort();
  const keep = new Set(dates.slice(-keepDays));
  return Object.fromEntries(Object.entries(games).filter(([k]) => !DATED_KEY.test(k) || keep.has(k.slice(0, 10))));
}

export function saveData(data: StoredData, store: Storage | null = storage()): void {
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ ...data, games: pruneGames(data.games) }));
  } catch {
    /* storage full or unavailable — gameplay continues in memory */
  }
}
