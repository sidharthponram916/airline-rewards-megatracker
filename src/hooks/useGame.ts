"use client";

import { useCallback, useMemo, useState } from "react";
import type { Challenge, City, Difficulty, GameState, GameType, JourneySummary, Region, RoundResult } from "@/types";
import type { CityIndex } from "@/lib/geography/nearest-city";
import { classicChallenge, newClassicSeed, officialDailyChallenge } from "@/lib/game/challenge-generator";
import {
  GameError,
  continueJourney,
  createGameState,
  currentCity,
  deriveRoundResults,
  reconcileGameState,
  startGame,
  submitGuess,
  summarizeJourney,
} from "@/lib/game/game-engine";
import { utcToday } from "@/lib/game/dates";
import { filterHistory, recordGameCompleted, recordGameStarted } from "@/lib/storage/statistics";
import { classicKey, dailyKey, gameKey, type StoredData } from "@/lib/storage/game-storage";
import { useStore } from "./useStore";

/** Playable game types. */
export type PlayableType = Extract<GameType, "daily" | "classic">;

/** The UTC date of the page session. Fixed at mount so a game spanning midnight keeps its puzzle. */
export function useSessionDate(): string {
  const [date] = useState(() => utcToday());
  return date;
}

const challengeCache = new Map<string, Challenge>();

function cached(key: string, make: () => Challenge): Challenge {
  let c = challengeCache.get(key);
  if (!c) {
    c = make();
    challengeCache.set(key, c);
  }
  return c;
}

/** The puzzle a stored game belongs to: Daily from (date, region), Classic from its seed. */
export function challengeForGame(index: CityIndex, game: Pick<GameState, "type" | "date" | "region" | "difficulty" | "seed">): Challenge {
  return game.type === "classic"
    ? cached(`classic:${game.region}:${game.difficulty}:${game.seed}`, () => classicChallenge(index, game.region, game.difficulty, game.seed, game.date))
    : cached(`daily:${game.date}:${game.region}`, () => officialDailyChallenge(index, game.date, game.region));
}

function storageKey(type: PlayableType, region: Region, date: string): string {
  return type === "daily" ? dailyKey(date, region) : classicKey(region);
}

/** A stored game validated against its regenerated puzzle (null when missing or stale). */
export function validGame(data: StoredData, index: CityIndex, key: string): GameState | null {
  const g = data.games[key];
  if (!g || (g.type !== "daily" && g.type !== "classic")) return null;
  try {
    return reconcileGameState(challengeForGame(index, g), g, index);
  } catch {
    return null; // e.g. a malformed seed
  }
}

export interface GameSummaryStatus {
  status: "none" | "in-progress" | "completed";
  difficulty: Difficulty | null;
  /** Zero-based round for in-progress games. */
  currentRound: number;
  finalScore: number | null;
}

/** At-a-glance status of a region's Daily (today) or current Classic game, for the hub. */
export function gameStatus(data: StoredData, index: CityIndex, type: PlayableType, region: Region, date: string): GameSummaryStatus {
  const g = validGame(data, index, storageKey(type, region, date));
  if (!g || g.status === "not-started") return { status: "none", difficulty: null, currentRound: 0, finalScore: null };
  return {
    status: g.status === "completed" ? "completed" : "in-progress",
    difficulty: g.difficulty,
    currentRound: g.currentRound,
    finalScore: g.finalScore,
  };
}

/** Highest completed score for a region (Daily) or region + difficulty (Classic), excluding one challenge. */
export function personalBest(data: StoredData, type: PlayableType, region: Region, difficulty?: Difficulty, excludeChallengeId?: string): number | null {
  const h = filterHistory(data.stats, { type, region, difficulty: type === "classic" ? difficulty : undefined }).filter(
    (r) => r.challengeId !== excludeChallengeId,
  );
  return h.length ? Math.max(...h.map((r) => r.score)) : null;
}

const write = (d: StoredData, game: GameState): StoredData => ({ ...d, games: { ...d.games, [gameKey(game)]: game } });

/**
 * Starts today's Daily for a region. The Daily is one official attempt: if it already exists
 * (in progress or completed) nothing changes.
 */
export function useStartDaily(index: CityIndex | null, date: string): (region: Region) => void {
  const { update } = useStore();
  return useCallback(
    (region: Region) => {
      if (!index) return;
      update((d) => {
        if (validGame(d, index, dailyKey(date, region))) return d;
        const challenge = officialDailyChallenge(index, date, region);
        return { ...write(d, startGame(challenge, createGameState(challenge), index)), stats: recordGameStarted(d.stats) };
      });
    },
    [index, date, update],
  );
}

/** Starts a new random Classic game, replacing the region's previous Classic game. */
export function useStartClassic(index: CityIndex | null, date: string): (region: Region, difficulty: Difficulty) => void {
  const { update } = useStore();
  return useCallback(
    (region: Region, difficulty: Difficulty) => {
      if (!index) return;
      const challenge = classicChallenge(index, region, difficulty, newClassicSeed(), date);
      update((d) => ({ ...write(d, startGame(challenge, createGameState(challenge), index)), stats: recordGameStarted(d.stats) }));
    },
    [index, date, update],
  );
}

export interface ActiveGame {
  challenge: Challenge;
  state: GameState;
  location: City;
  startCity: City;
  results: RoundResult[];
  summary: JourneySummary | null;
  visited: Set<number>;
  /** Highest score in this mode before the current game. */
  previousBest: number | null;
  submit: (cityId: number) => string | null;
  advance: () => void;
}

export type GameResult = { status: "loading" } | { status: "missing" } | ({ status: "ready" } & ActiveGame);

/**
 * Binds the pure engine to persistent storage for a region's Daily (today) or Classic game. Every
 * transition runs as a read-modify-write on the latest stored data, so rapid double-submits and
 * other tabs see consistent state, and invalid transitions are no-ops.
 */
export function useGame(type: PlayableType, region: Region, index: CityIndex | null): GameResult {
  const { data, update } = useStore();
  const date = useSessionDate();
  const key = storageKey(type, region, date);

  const stored = data?.games[key];
  const challenge = useMemo(() => (index && stored ? challengeForGame(index, stored) : null), [index, stored]);
  const state = useMemo<GameState | null>(
    () => (challenge && index && stored ? reconcileGameState(challenge, stored, index) : null),
    [challenge, index, stored],
  );
  const results = useMemo(() => (challenge && state && index ? deriveRoundResults(challenge, state.guesses, index) : []), [challenge, state, index]);

  const mutate = useCallback(
    (fn: (game: GameState) => GameState, after?: (game: GameState, d: StoredData) => StoredData) => {
      if (!challenge || !index) return;
      update((d) => {
        const current = reconcileGameState(challenge, d.games[key], index);
        if (!current) return d;
        try {
          const next = fn(current);
          const out = write(d, next);
          return after ? after(next, out) : out;
        } catch (err) {
          if (err instanceof GameError) return d; // stale or duplicate action — ignore
          throw err;
        }
      });
    },
    [challenge, index, update, key],
  );

  const submit = useCallback(
    (cityId: number): string | null => {
      if (!challenge || !index || !state) return "Game not ready";
      try {
        submitGuess(challenge, state, cityId, index); // validate eagerly for user-facing errors
      } catch (err) {
        if (err instanceof GameError) return err.message;
        throw err;
      }
      mutate((game) => submitGuess(challenge, game, cityId, index));
      return null;
    },
    [challenge, index, state, mutate],
  );

  const advance = useCallback(() => {
    if (!challenge || !index) return;
    mutate(
      (game) => continueJourney(challenge, game, index),
      (next, d) => {
        if (next.status !== "completed") return d;
        const res = deriveRoundResults(challenge, next.guesses, index);
        const summary = summarizeJourney(challenge, res, index);
        if (!summary) return d;
        const record = {
          challengeId: challenge.id,
          type: challenge.type,
          date: challenge.date,
          region: challenge.region,
          difficulty: challenge.difficulty,
          variant: challenge.variant,
          puzzleNumber: challenge.puzzleNumber,
          score: summary.totalScore,
          driftKm: Math.round(summary.driftKm),
          roundScores: res.map((r) => r.score),
          completedAt: next.completedAt ?? new Date().toISOString(),
        };
        return { ...d, stats: recordGameCompleted(d.stats, record, challenge.date) };
      },
    );
  }, [challenge, index, mutate]);

  if (!index || !data) return { status: "loading" };
  if (!challenge || !state) return { status: "missing" };
  return {
    status: "ready",
    challenge,
    state,
    location: currentCity(challenge, state, index),
    startCity: index.get(challenge.startCityId)!,
    results,
    summary: state.status === "completed" ? summarizeJourney(challenge, results, index) : null,
    visited: new Set([challenge.startCityId, ...state.guesses]),
    previousBest: personalBest(data, type, region, challenge.difficulty, challenge.id),
    submit,
    advance,
  };
}

