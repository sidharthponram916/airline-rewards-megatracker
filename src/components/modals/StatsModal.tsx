"use client";

import { useState } from "react";
import type { Difficulty, DistanceUnit, GameType, Region, Statistics } from "@/types";
import { DIFFICULTIES, REGIONS } from "@/types";
import { DIFFICULTY_LABEL, REGION_LABEL } from "@/lib/data/difficulty";
import { deriveStatistics, effectiveStreak, filterHistory, recordRegion, type StatsFilter } from "@/lib/storage/statistics";
import { formatDistance, formatScore } from "@/lib/format";
import { utcToday } from "@/lib/game/dates";
import { Modal } from "./Modal";

const STATS_TYPES = ["daily", "classic"] as const satisfies readonly GameType[];
const TYPE_NAME: Record<GameType, string> = { daily: "Daily", classic: "Classic", competitive: "Competitive", party: "Party" };

interface StatsModalProps {
  open: boolean;
  onClose: () => void;
  stats: Statistics;
  initialFilter: StatsFilter;
  unit: DistanceUnit;
  /** Score of the game just finished, highlighted in the histogram. */
  highlightScore?: number | null;
}

function Segmented<T extends string>({ label, options, value, onChange, name }: {
  label: string;
  options: readonly T[];
  value: T | null;
  onChange: (v: T | null) => void;
  name: (v: T) => string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line-strong p-0.5 text-sm">
      {([null, ...options] as (T | null)[]).map((f) => (
        <button
          key={f ?? "all"}
          type="button"
          role="radio"
          aria-checked={value === f}
          onClick={() => onChange(f)}
          className={`rounded-sm px-3 py-1.5 font-medium ${value === f ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
        >
          {f ? name(f) : "All"}
        </button>
      ))}
    </div>
  );
}

export function StatsModal({ open, onClose, stats, initialFilter, unit, highlightScore }: StatsModalProps) {
  const [type, setType] = useState<GameType | null>(initialFilter.type ?? null);
  const [region, setRegion] = useState<Region | null>(initialFilter.region ?? null);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(initialFilter.difficulty ?? null);
  const s = stats;
  const filter: StatsFilter = { type: type ?? undefined, region: region ?? undefined, difficulty: difficulty ?? undefined };
  const filtered = type !== null || region !== null || difficulty !== null;
  const d = deriveStatistics(s, filter);
  const history = filterHistory(s, filter);
  const filterName = [type ? TYPE_NAME[type] : null, region ? REGION_LABEL[region].name : null, difficulty ? DIFFICULTY_LABEL[difficulty].name : null].filter(Boolean).join(" · ");
  const today = utcToday();

  const tiles: [string, string][] = [
    ...(filtered
      ? ([["Completed", String(history.length)]] as [string, string][])
      : ([["Played", String(s.gamesPlayed)], ["Completed", String(s.gamesCompleted)]] as [string, string][])),
    ["Current streak", String(effectiveStreak(s, today))],
    ["Longest streak", String(s.longestStreak)],
    ["Average score", d.averageScore === null ? "—" : formatScore(d.averageScore)],
    ["Highest score", d.highestScore === null ? "—" : formatScore(d.highestScore)],
    ["Average drift", d.averageDriftKm === null ? "—" : formatDistance(d.averageDriftKm, unit)],
  ];
  const max = Math.max(1, ...d.distribution.map((b) => b.count));
  const recent = [...history].slice(-10).reverse();

  return (
    <Modal open={open} onClose={onClose} title="Statistics">
      <div className="mb-5 flex flex-wrap gap-2">
        <Segmented label="Mode" options={STATS_TYPES} value={type} onChange={setType} name={(t) => TYPE_NAME[t]} />
        <Segmented label="Region" options={REGIONS} value={region} onChange={setRegion} name={(r) => REGION_LABEL[r].name} />
        <Segmented label="Difficulty" options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} name={(x) => DIFFICULTY_LABEL[x].name} />
      </div>

      <dl className="grid grid-cols-3 gap-x-4 gap-y-4 sm:grid-cols-4">
        {tiles.map(([k, v]) => (
          <div key={k}>
            <dd className="tabular font-display text-2xl font-semibold leading-none text-ink">{v}</dd>
            <dt className="mt-1 text-xs text-muted">{k}</dt>
          </div>
        ))}
      </dl>

      <h3 className="mt-7 text-sm font-semibold">Score distribution</h3>
      {history.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{filtered ? `Finish a ${filterName} journey to start this history.` : "Finish a journey to start your history."}</p>
      ) : (
        <>
          <div className="mt-3 flex h-36 items-end gap-[2px] border-b border-line-strong" aria-hidden>
            {d.distribution.map((b) => {
              const hit = highlightScore != null && highlightScore >= b.min && highlightScore <= b.max;
              return (
                <div key={b.min} className="group relative flex h-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-[4px] transition-opacity group-hover:opacity-80"
                    style={{ height: b.count ? `${(b.count / max) * 100}%` : "0", minHeight: b.count ? 3 : 0, background: hit ? "var(--track)" : "var(--signal)" }}
                  />
                  <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-sm bg-ink px-1.5 py-0.5 text-[11px] text-bg group-hover:block">
                    {formatScore(b.min)}–{formatScore(b.max)}: {b.count}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex gap-[2px] text-[10px] text-muted" aria-hidden>
            {d.distribution.map((b, i) => (
              <span key={b.min} className="flex-1 text-center">{i % 2 === 0 ? b.label : ""}</span>
            ))}
          </div>
          <table className="sr-only">
            <caption>Number of games by total score</caption>
            <thead><tr><th>Score range</th><th>Games</th></tr></thead>
            <tbody>
              {d.distribution.map((b) => (
                <tr key={b.min}><td>{b.min}–{b.max}</td><td>{b.count}</td></tr>
              ))}
            </tbody>
          </table>

          <h3 className="mt-7 text-sm font-semibold">Recent journeys</h3>
          <ul className="mt-2 divide-y divide-line text-sm">
            {recent.map((h) => (
              <li key={h.challengeId} className="tabular flex justify-between py-1.5">
                <span className="text-muted">
                  {h.puzzleNumber > 0 ? `#${h.puzzleNumber}` : "Preview"} · {h.date ?? h.challengeId.slice(0, 10)}
                  {` · ${REGION_LABEL[recordRegion(h)].short}`}
                  {h.difficulty ? ` · ${DIFFICULTY_LABEL[h.difficulty].name}` : ""}
                </span>
                <span className="text-ink">
                  {formatScore(h.score)} <span className="text-muted">· {formatDistance(h.driftKm, unit)} drift</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
