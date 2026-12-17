"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { City, Region } from "@/types";
import { useGameData } from "@/hooks/useGameData";
import { useGame, useSessionDate, useStartClassic, useStartDaily, type PlayableType } from "@/hooks/useGame";
import { useStore } from "@/hooks/useStore";
import { REGION_LABEL, isGuessable } from "@/lib/data/difficulty";
import { gameLabel } from "@/lib/modes";
import { currentRoundIndex } from "@/lib/game/game-engine";
import { haversineDistance, initialBearing } from "@/lib/geography";
import { effectiveStreak } from "@/lib/storage/statistics";
import { utcToday } from "@/lib/game/dates";
import { AppShell, formatPuzzleLabel } from "@/components/layout/AppShell";
import { Compass } from "./Compass";
import { CitySearch } from "./CitySearch";
import { CurrentLocation } from "./CurrentLocation";
import { NavigationInstruction } from "./NavigationInstruction";
import { RoundProgress } from "./RoundProgress";
import { RoundResult } from "./RoundResult";
import { JourneySummary } from "./JourneySummary";

const usaOnly = (c: City) => isGuessable(c, "usa");
const worldOnly = (c: City) => isGuessable(c, "world");

const COMPASS_SIZE = "w-[min(86vw,44dvh,25rem)] sm:w-[min(80vw,48dvh,27rem)]";

export function GameApp({ type, region }: { type: PlayableType; region: Region }) {
  const data = useGameData();
  const { data: store } = useStore();
  const index = data.status === "ready" ? data.index : null;
  const date = useSessionDate();
  const loaded = useGame(type, region, index);
  const startDaily = useStartDaily(index, date);
  const startClassic = useStartClassic(index, date);
  const game = loaded.status === "ready" ? loaded : null;
  const [selection, setSelection] = useState<{ key: string; city: City | null; error: string | null }>({ key: "", city: null, error: null });

  // Selection and errors belong to a single round; they reset automatically when it changes.
  const roundKey = game ? `${game.challenge.id}:${game.state.guesses.length}:${game.state.status}` : "";
  const selected = selection.key === roundKey ? selection.city : null;
  const error = selection.key === roundKey ? selection.error : null;
  const setSelected = (city: City | null) => setSelection({ key: roundKey, city, error: null });

  const unit = store?.settings.unit ?? "km";
  const mode = gameLabel(type, region, game?.challenge.difficulty ?? "medium");
  const puzzleLabel = type === "daily" && game ? formatPuzzleLabel(game.challenge.puzzleNumber, game.challenge.date, mode) : mode;

  const travel = () => {
    if (!game || !selected) return;
    const err = game.submit(selected.id);
    if (err) setSelection({ key: roundKey, city: selected, error: err });
  };

  let body: React.ReactNode;
  if (data.status === "error") {
    body = (
      <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 py-24 text-center">
        <p className="font-display text-xl">The compass needle is spinning.</p>
        <p className="text-sm text-muted">{data.message}. Check your connection and try again.</p>
        <button type="button" onClick={data.retry} className="h-11 rounded-md bg-ink px-5 font-semibold text-bg">Retry</button>
      </div>
    );
  } else if (loaded.status === "missing") {
    body =
      type === "daily" ? (
        <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 py-24 text-center">
          <p className="font-display text-xl text-ink">Today’s {REGION_LABEL[region].name} Daily Challenge</p>
          <p className="text-sm text-muted">Five set rounds, the same for everyone. You get one official attempt — it starts as soon as you begin.</p>
          <button type="button" onClick={() => startDaily(region)} className="flex h-11 items-center gap-2 rounded-md bg-ink px-5 font-semibold text-bg">
            Start the Daily <ArrowRight aria-hidden className="size-4" />
          </button>
        </div>
      ) : (
        <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 py-24 text-center">
          <p className="font-display text-xl text-ink">No {REGION_LABEL[region].name} Classic game in progress.</p>
          <p className="text-sm text-muted">Choose a difficulty on the home page to start one.</p>
          <Link href="/" className="flex h-11 items-center gap-2 rounded-md bg-ink px-5 font-semibold text-bg">
            Choose a game <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      );
  } else if (!game || !store) {
    body = (
      <div className="flex flex-col items-center gap-6 px-4 pt-10" aria-busy="true">
        <div className="h-10 w-56 animate-pulse rounded-md bg-surface" />
        <Compass bearing={null} distanceKm={null} unit={unit} className={`${COMPASS_SIZE} opacity-60`} />
        <p className="text-sm text-muted">Unfolding the map…</p>
      </div>
    );
  } else if (game.state.status === "completed" && game.summary) {
    body = (
      <JourneySummary
        challenge={game.challenge}
        summary={game.summary}
        results={game.results}
        unit={unit}
        streak={effectiveStreak(store.stats, utcToday())}
        previousBest={game.previousBest}
        onPlayAgain={type === "classic" ? () => startClassic(region, game.challenge.difficulty) : undefined}
      />
    );
  } else {
    const roundIdx = currentRoundIndex(game.state);
    const instruction = game.challenge.instructions[roundIdx]!;
    const status = game.state.status;
    const result = status === "round-result" ? game.results[roundIdx] : undefined;

    body = (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-4 pb-8 pt-4 sm:gap-5 sm:pt-6">
        <RoundProgress results={game.results} current={roundIdx} />
        <CurrentLocation city={game.location} region={region} label={result ? "Travelling from" : `Round ${roundIdx + 1} of 5 · You are in`} />

        <Compass
          bearing={instruction.bearing}
          distanceKm={instruction.distanceKm}
          unit={unit}
          result={
            result
              ? {
                  actualBearing: result.actualBearing,
                  actualDistanceKm: result.actualDistanceKm,
                  guessName: result.guess.name,
                  answer:
                    result.closestCity.id === result.guess.id
                      ? null
                      : {
                          name: result.closestCity.name,
                          bearing: initialBearing(result.from, result.closestCity),
                          distanceKm: haversineDistance(result.from, result.closestCity),
                        },
                }
              : null
          }
          className={COMPASS_SIZE}
        />

        {status === "guessing" && (
          <>
            <NavigationInstruction instruction={instruction} unit={unit} />
            <form
              className="flex w-full gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                travel();
              }}
            >
              {data.status === "ready" && (
                <CitySearch
                  key={roundKey}
                  search={data.search}
                  visited={game.visited}
                  selected={selected}
                  onSelect={setSelected}
                  onSubmit={travel}
                  filter={region === "usa" ? usaOnly : worldOnly}
                  region={region}
                  placeholder={region === "usa" ? "Search for a US city…" : undefined}
                />
              )}
              <button
                type="submit"
                disabled={!selected}
                className="flex h-12 shrink-0 items-center gap-2 rounded-md bg-signal px-5 font-semibold text-on-signal transition-opacity enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Travel <ArrowRight aria-hidden className="size-4" />
              </button>
            </form>
            {error && <p role="alert" className="text-sm text-[var(--rate-lost)]">{error}</p>}
          </>
        )}

        {result && <RoundResult result={result} region={region} unit={unit} isFinal={roundIdx === 4} onContinue={game.advance} />}
      </div>
    );
  }

  return (
    <AppShell
      puzzleLabel={puzzleLabel}
      showBack
      statsFilter={{ type, region, difficulty: type === "classic" ? game?.challenge.difficulty : undefined }}
      highlightScore={game?.summary?.totalScore ?? null}
    >
      {body}
    </AppShell>
  );
}
