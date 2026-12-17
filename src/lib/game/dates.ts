/** Configurable puzzle epoch: puzzle #1 is played on this UTC date. */
export const PUZZLE_EPOCH = process.env.NEXT_PUBLIC_PUZZLE_EPOCH ?? "2027-01-01";

const DAY_MS = 86_400_000;

export function isUtcDateString(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && toUtcDateString(new Date(`${s}T00:00:00Z`)) === s;
}

export function toUtcDateString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function utcToday(now: Date = new Date()): string {
  return toUtcDateString(now);
}

export function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return toUtcDateString(new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS));
}

/** Difference in whole UTC days, b − a. */
export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}

/** Puzzle #1 on the epoch date; zero/negative numbers are pre-launch previews. */
export function puzzleNumberFor(date: string, epoch: string = PUZZLE_EPOCH): number {
  return daysBetween(epoch, date) + 1;
}

export function nextUtcMidnight(date: string): string {
  return new Date(Date.parse(`${addDays(date, 1)}T00:00:00Z`)).toISOString();
}

export function msUntilNextPuzzle(now: Date = new Date()): number {
  return Date.parse(nextUtcMidnight(utcToday(now))) - now.getTime();
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}
