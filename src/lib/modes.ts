import type { Difficulty, GameType, Region } from "@/types";
import { DIFFICULTY_LABEL, REGION_LABEL } from "@/lib/data/difficulty";

export interface GameTypeInfo {
  type: GameType;
  name: string;
  blurb: string;
  /** Competitive and Party are listed but not yet playable. */
  available: boolean;
}

/** Every game type, in hub order. Each is available independently for USA and World. */
export const GAME_TYPES: readonly GameTypeInfo[] = [
  { type: "daily", name: "Daily Challenge", blurb: "Five set rounds, one official attempt per region each day. Daily leaderboard and streak.", available: true },
  { type: "classic", name: "Classic", blurb: "Unlimited random five-round games. Chase your personal best.", available: true },
  { type: "competitive", name: "Competitive", blurb: "Ranked 1v1 duels: shared prompts, accuracy-based damage, Elo and divisions.", available: false },
  { type: "party", name: "Party", blurb: "Private lobbies with join codes, shared prompts and a live leaderboard.", available: false },
];

export function gameTypeInfo(type: GameType): GameTypeInfo {
  return GAME_TYPES.find((t) => t.type === type)!;
}

/** "USA · Daily", "World · Classic · Hard". */
export function gameLabel(type: GameType, region: Region, difficulty: Difficulty): string {
  const r = REGION_LABEL[region].short;
  if (type === "daily") return `${r} · Daily`;
  if (type === "classic") return `${r} · Classic · ${DIFFICULTY_LABEL[difficulty].name}`;
  return `${r} · ${gameTypeInfo(type).name}`;
}

/** Route of a playable game: /daily/usa, /classic/world. */
export function gamePath(type: GameType, region: Region): string {
  return `/${type}/${region}`;
}
