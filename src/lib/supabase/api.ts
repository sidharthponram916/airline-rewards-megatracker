import type { SupabaseClient } from "@supabase/supabase-js";
import type { Region } from "@/types";
import { addDays } from "@/lib/game/dates";

/** Display names: 3–20 letters, digits, spaces, underscores or hyphens (mirrors the database check). */
export const DISPLAY_NAME_PATTERN = /^[A-Za-z0-9_ -]{3,20}$/;

export interface OfficialResult {
  total: number;
  roundScores: number[];
  /** 1-based position on the day's leaderboard for the region. */
  rank: number;
  entries: number;
  /** Consecutive UTC days with an official Daily in this region. */
  streak: number;
  /** True when this attempt had already been posted (the stored result is returned). */
  alreadySubmitted: boolean;
}

export type SubmitError = { error: string; message: string };

export interface DailySubmission {
  date: string;
  region: Region;
  guesses: number[];
  /** Puzzle fingerprint the client played, so a client/server mismatch is detected. */
  fingerprint: string;
}

/** Posts a finished Daily to the authoritative scoring function. The SDK attaches the user's session. */
export async function submitDaily(client: SupabaseClient, body: DailySubmission): Promise<OfficialResult | SubmitError> {
  const { data, error } = await client.functions.invoke<OfficialResult>("submit-daily", { body });
  if (!error && data) return data;
  const res = (error as { context?: unknown } | null)?.context;
  if (res instanceof Response) {
    try {
      const json = (await res.json()) as Partial<SubmitError>;
      if (json.error) return { error: json.error, message: json.message ?? "Could not post your score" };
    } catch {
      /* fall through */
    }
  }
  return { error: "network", message: "Could not reach the score server. Try again in a moment." };
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  total: number;
  roundScores: number[];
  completedAt: string;
}

/** Top of a day's leaderboard for a region: one indexed query (date, region, total desc, completed_at). */
export async function fetchLeaderboard(client: SupabaseClient, region: Region, date: string, limit = 100): Promise<LeaderboardEntry[]> {
  const { data, error } = await client
    .from("daily_results")
    .select("user_id, total, round_scores, completed_at, profiles(display_name)")
    .eq("date", date)
    .eq("region", region)
    .order("total", { ascending: false })
    .order("completed_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  type Row = { user_id: string; total: number; round_scores: number[]; completed_at: string; profiles: { display_name: string } | { display_name: string }[] | null };
  return ((data ?? []) as Row[]).map((r) => {
    const profile = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    return { userId: r.user_id, displayName: profile?.display_name ?? "Player", total: r.total, roundScores: r.round_scores, completedAt: r.completed_at };
  });
}

export interface Profile {
  displayName: string;
  /** False until the player has picked their own name (new accounts get a generated default). */
  nameChosen: boolean;
}

export async function fetchProfile(client: SupabaseClient, userId: string): Promise<Profile | null> {
  const { data } = await client.from("profiles").select("display_name, name_chosen").eq("id", userId).maybeSingle();
  const row = data as { display_name: string; name_chosen: boolean } | null;
  return row ? { displayName: row.display_name, nameChosen: row.name_chosen } : null;
}

/** Returns an error message, or null on success. */
export async function updateDisplayName(client: SupabaseClient, userId: string, name: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!DISPLAY_NAME_PATTERN.test(trimmed)) return "Use 3–20 letters, numbers, spaces, _ or -.";
  const { error } = await client.from("profiles").update({ display_name: trimmed }).eq("id", userId);
  if (!error) return null;
  return error.code === "23505" ? "That name is taken." : "Could not save your name.";
}

const OFFICIAL_KEY = "compass:official";

/** Official results already posted from this browser, so revisiting a summary needs no request. */
export function cachedOfficial(userId: string, date: string, region: Region): OfficialResult | null {
  try {
    const all = JSON.parse(localStorage.getItem(OFFICIAL_KEY) ?? "{}") as Record<string, OfficialResult>;
    return all[`${userId}:${date}:${region}`] ?? null;
  } catch {
    return null;
  }
}

export function cacheOfficial(userId: string, date: string, region: Region, result: OfficialResult): void {
  try {
    const all = JSON.parse(localStorage.getItem(OFFICIAL_KEY) ?? "{}") as Record<string, OfficialResult>;
    // Keep the cache small: only the last week matters. Keys are `${userId}:${date}:${region}`.
    const cutoff = addDays(date, -7);
    const recent = Object.fromEntries(Object.entries(all).filter(([k]) => (k.split(":")[1] ?? "") >= cutoff));
    localStorage.setItem(OFFICIAL_KEY, JSON.stringify({ ...recent, [`${userId}:${date}:${region}`]: result }));
  } catch {
    /* storage unavailable — the summary will re-request (the server returns the stored result) */
  }
}
