export interface Coordinates {
  lat: number;
  lon: number;
}

export interface City extends Coordinates {
  id: number;
  name: string;
  alternateNames: string[];
  countryCode: string;
  countryName: string;
  continent: string;
  admin1: string | null;
  population: number;
  isCapital: boolean;
  /** Number of languages with a name for this place — a proxy for how well known it is. */
  prominence: number;
  /** Wikimedia sitelinks (mostly Wikipedia language editions with an article) — base fame metric. */
  sitelinks: number;
  /** Major cities are what targets are built around and what answers are revealed from. */
  isMajor: boolean;
}

export type CompassPoint =
  | "N" | "NNE" | "NE" | "ENE"
  | "E" | "ESE" | "SE" | "SSE"
  | "S" | "SSW" | "SW" | "WSW"
  | "W" | "WNW" | "NW" | "NNW";

export type DirectionPrecision = 4 | 8 | 16;

export interface RoundConfig {
  round: number;
  minDistanceKm: number;
  maxDistanceKm: number;
  distanceStepKm: number;
  precision: DirectionPrecision;
}

export interface NavigationInstruction {
  round: number;
  direction: CompassPoint;
  bearing: number;
  distanceKm: number;
}

/**
 * How recognisable the cities are — both the starting city and the cities the targets are built
 * around (the revealed "best answers"). The scoring formula is identical across difficulties.
 */
export type Difficulty = "easy" | "medium" | "hard";
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];

/** Where the journey takes place. "usa" keeps the start, every target and every guess in the contiguous US. */
export type Region = "world" | "usa";
export const REGIONS: readonly Region[] = ["world", "usa"];

/**
 * Game types. Daily and Classic are playable; Competitive (ranked 1v1) and Party (private lobbies)
 * are reserved so storage, labels and the hub can grow into them without a schema change.
 */
export type GameType = "daily" | "classic" | "competitive" | "party";

/** What the player chooses for each game. */
export interface GameMode {
  region: Region;
  difficulty: Difficulty;
}

export interface Challenge {
  /** Stable identifier: `${utcDate}:${region}:${difficulty}:${variant}` (Classic: `classic:${seed}`). */
  id: string;
  type: GameType;
  /** Seed the puzzle was generated from; with the generator version it fully determines the puzzle. */
  seed: string;
  /** UTC date (YYYY-MM-DD) the puzzle belongs to. */
  date: string;
  region: Region;
  difficulty: Difficulty;
  /**
   * 1-based puzzle number within (date, region, difficulty). Playing the same mode again on one
   * day gives the next variant, so every player's 2nd "World · Easy" of the day is the same puzzle.
   */
  variant: number;
  /** 1-based puzzle number counted from the epoch; ≤ 0 means a pre-launch preview puzzle. */
  puzzleNumber: number;
  startCityId: number;
  instructions: NavigationInstruction[];
  /** Distance/direction configuration for each round. */
  rounds: RoundConfig[];
  /** ISO timestamp of the next UTC midnight after `date`. */
  resetsAt: string;
  generatorVersion: number;
  /** Compact digest of the generated puzzle; saved progress is only valid for a matching puzzle. */
  fingerprint: string;
}

export type Rating = "exceptional" | "great" | "good" | "off-course" | "lost";

export interface RoundResult {
  round: number;
  instruction: NavigationInstruction;
  from: City;
  guess: City;
  /** Target relative to the player's own position (what the round is scored against). */
  localTarget: Coordinates;
  /** Where the intended (perfect) route is after this round. */
  intendedTarget: Coordinates;
  requestedDistanceKm: number;
  actualDistanceKm: number;
  requestedBearing: number;
  actualBearing: number;
  angularError: number;
  errorKm: number;
  score: number;
  rating: Rating;
  /** Best available city from the mode's answer pool (excluding cities already visited before the guess). */
  closestCity: City;
  closestCityErrorKm: number;
}

export type GameStatus = "not-started" | "guessing" | "round-result" | "completed";

/**
 * Persisted progress for one of the day's games. `guesses` is the source of truth; the
 * snapshot fields (currentRound, roundScores, currentCityId, finalScore) are derived from it and
 * re-verified whenever saved data is loaded.
 */
export interface GameState {
  schemaVersion: number;
  challengeId: string;
  date: string;
  type: GameType;
  /** Puzzle seed (lets a Classic game be regenerated from storage). */
  seed: string;
  region: Region;
  difficulty: Difficulty;
  variant: number;
  /** Must equal the challenge's fingerprint, otherwise the saved attempt is for a different puzzle. */
  fingerprint: string;
  status: GameStatus;
  /** City IDs selected by the player, in order. */
  guesses: number[];
  /** Zero-based index of the round being played or reviewed. */
  currentRound: number;
  roundScores: number[];
  /** City the player is currently standing in. */
  currentCityId: number;
  finalScore: number | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface JourneySummary {
  totalScore: number;
  averageScore: number;
  bestRound: RoundResult;
  finalCity: City;
  intendedFinal: Coordinates;
  closestToIntendedFinal: City;
  driftKm: number;
  totalDistanceKm: number;
  intendedRoute: Coordinates[];
  playerRoute: City[];
}

export interface CompletedGameRecord {
  challengeId: string;
  /** Absent on records saved before difficulties existed. */
  date?: string;
  difficulty?: Difficulty;
  /** Absent on records saved before regions existed (those were all "world"). */
  region?: Region;
  /** Absent on records saved before game types existed (those were daily-limited games). */
  type?: GameType;
  variant?: number;
  puzzleNumber: number;
  score: number;
  driftKm: number;
  roundScores: number[];
  completedAt: string;
}

export interface Statistics {
  gamesPlayed: number;
  gamesCompleted: number;
  currentStreak: number;
  longestStreak: number;
  /** UTC date (YYYY-MM-DD) of the most recent day with at least one completed Daily Challenge. */
  lastCompletedDate: string | null;
  history: CompletedGameRecord[];
}

export type DistanceUnit = "km" | "mi";
export type ThemePreference = "system" | "light" | "dark";

export interface Settings {
  unit: DistanceUnit;
  theme: ThemePreference;
}
