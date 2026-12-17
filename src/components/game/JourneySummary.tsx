"use client";

import dynamic from "next/dynamic";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import type { Challenge, DistanceUnit, JourneySummary as Summary, Region, RoundResult } from "@/types";
import { MAX_TOTAL_SCORE, ratingFor } from "@/lib/game/scoring";
import { buildShareText } from "@/lib/game/share";
import { formatDistance, formatInstructionDistance, formatScore } from "@/lib/format";
import { compassPointName } from "@/lib/geography/bearing";
import { RATING_COLOR } from "./rating-style";
import { PlaceFlag, placeName } from "./PlaceFlag";
import { ShareButton } from "./ShareButton";
import { Countdown } from "./Countdown";
import { gameLabel } from "@/lib/modes";
import { OfficialScore } from "./OfficialScore";

const JourneyMap = dynamic(() => import("./JourneyMap"), {
  ssr: false,
  loading: () => <div className="aspect-[16/9] w-full animate-pulse rounded-md border border-line bg-surface" aria-label="Loading map" />,
});

interface JourneySummaryProps {
  challenge: Challenge;
  summary: Summary;
  results: RoundResult[];
  unit: DistanceUnit;
  streak: number;
  previousBest: number | null;
  /** Classic only: starts another game in the same region and difficulty. */
  onPlayAgain?: () => void;
}

export function JourneySummary({ challenge, summary, results, unit, streak, previousBest, onPlayAgain }: JourneySummaryProps) {
  const reduced = useReducedMotion();
  const [selected, setSelected] = useState<number | null>(null);
  const personalBest = Math.max(previousBest ?? 0, summary.totalScore);
  const isNewBest = previousBest !== null && summary.totalScore > previousBest;
  const share = buildShareText({
    type: challenge.type,
    region: challenge.region,
    difficulty: challenge.difficulty,
    puzzleNumber: challenge.puzzleNumber, results, driftKm: summary.driftKm, streak, unit });

  const stats: [string, string][] = [
    ["Average round", formatScore(summary.averageScore)],
    ["Best round", `Round ${summary.bestRound.round} · ${formatScore(summary.bestRound.score)}`],
    ["Final drift", formatDistance(summary.driftKm, unit)],
    ["Distance travelled", formatDistance(summary.totalDistanceKm, unit)],
    ["Daily streak", `${streak} ${streak === 1 ? "day" : "days"}`],
    [`Personal best · ${gameLabel(challenge.type, challenge.region, challenge.difficulty)}`, formatScore(personalBest)],
  ];

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pb-16 pt-4 sm:px-6"
    >
      <section className="text-center" aria-labelledby="summary-heading">
        <p className="text-[11px] font-semibold font-mono uppercase tracking-[0.18em] text-muted">Journey complete</p>
        <h1 id="summary-heading" className="mt-2 font-display text-6xl font-semibold tracking-tight text-ink sm:text-7xl">
          <span className="tabular">{formatScore(summary.totalScore)}</span>
          <span className="text-2xl font-normal text-muted sm:text-3xl"> / {formatScore(MAX_TOTAL_SCORE)}</span>
        </h1>
        {isNewBest && <p className="mt-2 text-sm font-semibold text-signal-ink">New personal best</p>}
        <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-muted">
          You ended in{" "}
          <strong className="font-semibold text-ink">
            {summary.finalCity.name}, {placeName(summary.finalCity, challenge.region)} <PlaceFlag city={summary.finalCity} region={challenge.region} />
          </strong>
          . The intended destination was near{" "}
          <strong className="font-semibold text-ink">
            {summary.closestToIntendedFinal.name}, {placeName(summary.closestToIntendedFinal, challenge.region)}{" "}
            <PlaceFlag city={summary.closestToIntendedFinal} region={challenge.region} />
          </strong>{" "}
          — <span className="tabular">{formatDistance(summary.driftKm, unit)}</span> away.
        </p>
      </section>

      <JourneyMap region={challenge.region} summary={summary} results={results} selectedRound={selected} onSelectRound={setSelected} unit={unit} />

      <section aria-label="Round by round">
        <ol className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-5">
          {results.map((r) => {
            const info = ratingFor(r.score);
            const isSel = selected === r.round;
            return (
              <li key={r.round} className="bg-bg">
                <button
                  type="button"
                  onClick={() => setSelected(isSel ? null : r.round)}
                  aria-pressed={isSel}
                  className={`flex h-full w-full flex-row items-center gap-3 p-3 text-left transition-colors sm:flex-col sm:items-start sm:gap-1 ${isSel ? "bg-surface" : "hover:bg-surface/60"}`}
                >
                  <span className="flex shrink-0 items-center gap-2 sm:w-full sm:justify-between">
                    <span className="text-xs font-semibold text-muted">Round {r.round}</span>
                    <span className="text-xs font-semibold" style={{ color: RATING_COLOR[r.rating] }}>
                      <span aria-hidden>{info.glyph} </span>
                      {info.label}
                    </span>
                  </span>
                  <span className="tabular hidden font-display text-2xl font-semibold text-ink sm:block">{r.score}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ink sm:w-full">
                    <PlaceFlag city={r.guess} region={challenge.region} />{" "}
                    {r.guess.name}
                  </span>
                  <span className="tabular font-display text-lg font-semibold text-ink sm:hidden">{r.score}</span>
                  <span className="hidden text-xs text-muted sm:block">
                    {formatInstructionDistance(r.requestedDistanceKm, unit)} {compassPointName(r.instruction.direction)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {selected !== null && results[selected - 1] && <RoundDetail result={results[selected - 1]!} region={challenge.region} unit={unit} />}
      </section>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5 sm:grid-cols-3">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="tabular mt-0.5 font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      <section className="mx-auto flex w-full max-w-sm flex-col items-center gap-6">
        {challenge.type === "daily" && <OfficialScore challenge={challenge} guesses={results.map((r) => r.guess.id)} />}
        <ShareButton text={share} />
        <NextSteps challenge={challenge} onPlayAgain={onPlayAgain} />
      </section>
    </motion.div>
  );
}

const secondaryBtn = "flex h-12 items-center justify-center gap-2 rounded-md border border-line-strong font-semibold text-ink hover:bg-surface";

function NextSteps({ challenge, onPlayAgain }: { challenge: Challenge; onPlayAgain?: () => void }) {
  if (challenge.type === "classic") {
    return (
      <div className="flex w-full flex-col gap-2">
        {onPlayAgain && (
          <button type="button" onClick={onPlayAgain} className="flex h-12 items-center justify-center gap-2 rounded-md border border-ink font-semibold text-ink hover:bg-surface">
            Play again · {gameLabel("classic", challenge.region, challenge.difficulty)} <ArrowRight aria-hidden className="size-4" />
          </button>
        )}
        <Link href="/" className="mt-1 text-center text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
          All games
        </Link>
      </div>
    );
  }
  return (
    <div className="flex w-full flex-col items-center gap-4">
      <div className="flex w-full flex-col gap-2">
        <Link href={`/leaderboard/${challenge.region}`} className={secondaryBtn}>
          Daily leaderboard <ArrowRight aria-hidden className="size-4" />
        </Link>
        <Link href="/" className={secondaryBtn}>
          Play Classic or the other Daily <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      <Countdown label="Next Daily in" onExpire={() => window.location.reload()} />
    </div>
  );
}

function RoundDetail({ result, region, unit }: { result: RoundResult; region: Region; unit: DistanceUnit }) {
  return (
    <div className="mt-3 rounded-md border border-line p-4 text-sm" aria-live="polite">
      <p className="text-ink">
        <span className="font-semibold">Round {result.round}:</span> from {result.from.name}, travel{" "}
        {formatInstructionDistance(result.requestedDistanceKm, unit)} {compassPointName(result.instruction.direction).toLowerCase()}. You chose{" "}
        <span className="font-semibold">{result.guess.name}</span> — {formatDistance(result.actualDistanceKm, unit)} away and{" "}
        {formatDistance(result.errorKm, unit)} from the target.
      </p>
      <p className="mt-1 text-muted">
        ★ Best answer: {result.closestCity.name}, {placeName(result.closestCity, region)} <PlaceFlag city={result.closestCity} region={region} /> ({formatDistance(result.closestCityErrorKm, unit)} from the target).
      </p>
    </div>
  );
}
