"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Lock } from "lucide-react";
import type { Difficulty, Region } from "@/types";
import { DIFFICULTIES, REGIONS } from "@/types";
import { useGameData } from "@/hooks/useGameData";
import { gameStatus, personalBest, useSessionDate, useStartClassic, useStartDaily, type GameSummaryStatus } from "@/hooks/useGame";
import { useStore } from "@/hooks/useStore";
import { DIFFICULTY_LABEL, MODE_EXAMPLES, REGION_LABEL } from "@/lib/data/difficulty";
import { GAME_TYPES, gamePath, gameTypeInfo } from "@/lib/modes";
import { puzzleNumberFor, utcToday } from "@/lib/game/dates";
import { effectiveStreak } from "@/lib/storage/statistics";
import { MAX_TOTAL_SCORE } from "@/lib/game/scoring";
import { formatScore } from "@/lib/format";
import { AppShell, formatPuzzleLabel } from "@/components/layout/AppShell";
import { Countdown } from "./Countdown";

/** 1–3 needle marks: a compact, non-colour difficulty cue. */
export function DifficultyMark({ difficulty }: { difficulty: Difficulty }) {
  const level = DIFFICULTIES.indexOf(difficulty) + 1;
  return (
    <span className="flex items-end gap-[3px]" aria-hidden>
      {[1, 2, 3].map((i) => (
        <span key={i} className={`w-[5px] rounded-[1px] ${i <= level ? "bg-signal" : "bg-line-strong"}`} style={{ height: 6 + i * 4 }} />
      ))}
    </span>
  );
}

const option = (checked: boolean) =>
  `flex cursor-pointer items-center gap-3 rounded-md border px-3 py-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-signal ${
    checked ? "border-ink bg-surface" : "border-line hover:border-line-strong"
  }`;
const primaryBtn =
  "flex h-12 w-full items-center justify-center gap-2 rounded-md bg-ink font-semibold text-bg transition-opacity enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
const sectionHead = "flex items-baseline justify-between border-b border-line pb-2";

function ScoreLine({ score }: { score: number }) {
  return (
    <span className="flex items-center gap-1.5 text-sm text-ink">
      <Check aria-hidden className="size-4 text-ok" />
      <span className="tabular font-semibold">{formatScore(score)}</span>
      <span className="text-muted">/ {formatScore(MAX_TOTAL_SCORE)}</span>
    </span>
  );
}

function DailyCard({ region, status, streak, onStart }: { region: Region; status: GameSummaryStatus; streak: number; onStart: () => void }) {
  const info = gameTypeInfo("daily");
  const name = REGION_LABEL[region].name;
  return (
    <section aria-labelledby="daily-heading" className="flex flex-col gap-3">
      <div className={sectionHead}>
        <h2 id="daily-heading" className="text-sm font-semibold text-ink">{info.name} · {name}</h2>
        <p className="tabular text-sm text-muted">{streak > 0 ? `${streak}-day streak` : "One attempt"}</p>
      </div>
      <p className="text-[15px] text-muted">{info.blurb}</p>
      {status.status === "completed" ? (
        <div className="flex items-center justify-between gap-4 rounded-md border border-line px-4 py-3">
          <ScoreLine score={status.finalScore ?? 0} />
          <span className="flex items-center gap-4 text-sm font-semibold text-ink">
            <Link href={`/leaderboard/${region}`} className="hover:underline">Leaderboard</Link>
            <Link href={gamePath("daily", region)} className="flex items-center gap-1 hover:underline">
              View <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </span>
        </div>
      ) : status.status === "in-progress" ? (
        <Link href={gamePath("daily", region)} className={primaryBtn} aria-label={`Resume today’s ${name} Daily, round ${status.currentRound + 1} of 5`}>
          Resume · Round {status.currentRound + 1} of 5 <ArrowRight aria-hidden className="size-4" />
        </Link>
      ) : (
        <button type="button" onClick={onStart} className={primaryBtn}>
          Play today’s {name} Daily <ArrowRight aria-hidden className="size-4" />
        </button>
      )}
    </section>
  );
}

function ClassicCard({ region, status, best, onStart }: { region: Region; status: GameSummaryStatus; best: (d: Difficulty) => number | null; onStart: (d: Difficulty) => void }) {
  const info = gameTypeInfo("classic");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  return (
    <section aria-labelledby="classic-heading" className="flex flex-col gap-3">
      <div className={sectionHead}>
        <h2 id="classic-heading" className="text-sm font-semibold text-ink">{info.name} · {REGION_LABEL[region].name}</h2>
        <p className="text-sm text-muted">Unlimited</p>
      </div>
      <p className="text-[15px] text-muted">{info.blurb}</p>
      {status.status === "in-progress" && status.difficulty && (
        <Link
          href={gamePath("classic", region)}
          className="flex items-center justify-between gap-4 rounded-md border border-line-strong px-4 py-3 text-sm font-semibold text-ink hover:bg-surface"
        >
          <span>Resume {DIFFICULTY_LABEL[status.difficulty].name} · Round {status.currentRound + 1} of 5</span>
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      )}
      <fieldset>
        <legend className="mb-2 text-xs font-semibold font-mono uppercase tracking-[0.14em] text-muted">Difficulty</legend>
        <div className="flex flex-col gap-2">
          {DIFFICULTIES.map((d) => {
            const pb = best(d);
            return (
              <label key={d} className={option(difficulty === d)}>
                <input type="radio" name="difficulty" value={d} checked={difficulty === d} onChange={() => setDifficulty(d)} className="sr-only" />
                <DifficultyMark difficulty={d} />
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-lg font-semibold leading-tight text-ink">{DIFFICULTY_LABEL[d].name}</span>
                  <span className="block text-sm text-muted">{DIFFICULTY_LABEL[d].blurb}</span>
                  <span className="block text-xs text-muted/90">e.g. {MODE_EXAMPLES[region][d].join(", ")}</span>
                </span>
                {pb !== null && <span className="tabular shrink-0 text-right text-xs text-muted">Best<br /><span className="font-semibold text-ink">{formatScore(pb)}</span></span>}
              </label>
            );
          })}
        </div>
      </fieldset>
      <button type="button" disabled={!difficulty} onClick={() => difficulty && onStart(difficulty)} className={primaryBtn}>
        {difficulty ? `Start Classic · ${DIFFICULTY_LABEL[difficulty].name}` : "Choose a difficulty"} <ArrowRight aria-hidden className="size-4" />
      </button>
      {status.status === "in-progress" && <p className="text-center text-xs text-muted">Starting a new game replaces the one in progress.</p>}
    </section>
  );
}

function ComingSoon() {
  return (
    <section aria-label="Coming soon" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {GAME_TYPES.filter((t) => !t.available).map((t) => (
        <div key={t.type} aria-disabled className="rounded-md border border-dashed border-line px-4 py-3 text-sm">
          <p className="flex items-center gap-1.5 font-semibold text-muted">
            <Lock aria-hidden className="size-3.5" /> {t.name} <span className="font-normal">· Coming soon</span>
          </p>
          <p className="mt-1 text-xs text-muted">{t.blurb}</p>
        </div>
      ))}
    </section>
  );
}

export function Hub() {
  const data = useGameData();
  const { data: store } = useStore();
  const router = useRouter();
  const date = useSessionDate();
  const index = data.status === "ready" ? data.index : null;
  const startDaily = useStartDaily(index, date);
  const startClassic = useStartClassic(index, date);
  const [region, setRegion] = useState<Region>("world");
  const label = formatPuzzleLabel(puzzleNumberFor(date), date);
  const dateLong = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const streak = store ? effectiveStreak(store.stats, utcToday()) : 0;
  const ready = index && store;

  return (
    <AppShell puzzleLabel={label}>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-8 px-4 pb-16 pt-8 sm:pt-12">
        <section className="text-center">
          <p className="text-[11px] font-semibold font-mono uppercase tracking-[0.18em] text-muted">{dateLong}</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">Five legs. One compass. No map.</h1>
          <p className="mt-3 text-[15px] text-muted">Play the Daily Challenge for your region, or as many Classic games as you like.</p>
        </section>

        <fieldset>
          <legend className="mb-2 text-xs font-semibold font-mono uppercase tracking-[0.14em] text-muted">Region</legend>
          <div className="grid grid-cols-2 gap-2">
            {REGIONS.map((r) => (
              <label key={r} className={option(region === r)}>
                <input type="radio" name="region" value={r} checked={region === r} onChange={() => setRegion(r)} className="sr-only" />
                <span aria-hidden className="text-xl">{r === "usa" ? "🇺🇸" : "🌍"}</span>
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{REGION_LABEL[r].name}</span>
                  <span className="block text-xs text-muted">{REGION_LABEL[r].blurb}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {data.status === "error" ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-sm text-muted">{data.message}.</p>
            <button type="button" onClick={data.retry} className="h-11 rounded-md bg-ink px-5 font-semibold text-bg">Retry</button>
          </div>
        ) : !ready ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <div className="h-6 w-40 animate-pulse rounded-md bg-surface" />
            <div className="h-40 animate-pulse rounded-md bg-surface" />
          </div>
        ) : (
          <>
            <DailyCard
              region={region}
              status={gameStatus(store, index, "daily", region, date)}
              streak={streak}
              onStart={() => {
                startDaily(region);
                router.push(gamePath("daily", region));
              }}
            />
            <ClassicCard
              key={region}
              region={region}
              status={gameStatus(store, index, "classic", region, date)}
              best={(d) => personalBest(store, "classic", region, d)}
              onStart={(d) => {
                startClassic(region, d);
                router.push(gamePath("classic", region));
              }}
            />
            <ComingSoon />
          </>
        )}

        <Countdown label="Next Daily in" onExpire={() => window.location.reload()} />
      </div>
    </AppShell>
  );
}
