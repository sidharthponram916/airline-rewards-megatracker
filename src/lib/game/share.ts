import type { Difficulty, GameType, Region, RoundResult } from "@/types";
import { gameLabel } from "@/lib/modes";
import { MAX_TOTAL_SCORE, ratingFor } from "./scoring";
import { formatDistance } from "@/lib/format";
import type { DistanceUnit } from "@/types";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "compass.example";

export interface ShareInput {
  type: GameType;
  region: Region;
  difficulty: Difficulty;
  puzzleNumber: number;
  results: RoundResult[];
  driftKm: number;
  streak: number;
  unit: DistanceUnit;
  siteUrl?: string;
}

/** Wordle-style spoiler-free summary: no cities, directions or answers. */
export function buildShareText({ type, region, difficulty, puzzleNumber, results, driftKm, streak, unit, siteUrl = SITE_URL }: ShareInput): string {
  const total = results.reduce((s, r) => s + r.score, 0);
  // Classic puzzles are random, so they have no puzzle number.
  const head = type !== "daily" ? "🧭 Compass" : puzzleNumber > 0 ? `🧭 Compass #${String(puzzleNumber).padStart(3, "0")}` : "🧭 Compass Preview";
  const title = `${head} · ${gameLabel(type, region, difficulty)}`;
  const lines = [
    title,
    "",
    `${total.toLocaleString("en-US")} / ${MAX_TOTAL_SCORE.toLocaleString("en-US")}`,
    results.map((r) => ratingFor(r.score).emoji).join(""),
    "",
    `Final drift: ${formatDistance(driftKm, unit)}`,
  ];
  if (type === "daily" && streak > 1) lines.push(`🔥 ${streak}-day streak`);
  lines.push("", siteUrl);
  return lines.join("\n");
}
