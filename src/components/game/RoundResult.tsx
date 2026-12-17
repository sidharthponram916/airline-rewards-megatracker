"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Flag } from "lucide-react";
import { useEffect, useRef } from "react";
import type { DistanceUnit, Region, RoundResult as Result } from "@/types";
import { ratingFor } from "@/lib/game/scoring";
import { describeBearing, formatBearing, formatDistance, formatInstructionDistance } from "@/lib/format";
import { compassPointName } from "@/lib/geography/bearing";
import { RATING_COLOR } from "./rating-style";
import { PlaceFlag, placeName } from "./PlaceFlag";

interface RoundResultProps {
  result: Result;
  region: Region;
  unit: DistanceUnit;
  isFinal: boolean;
  onContinue: () => void;
}

export function RoundResult({ result, region, unit, isFinal, onContinue }: RoundResultProps) {
  const reduced = useReducedMotion();
  const info = ratingFor(result.score);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bestWasPicked = result.closestCity.id === result.guess.id;
  // A well-placed smaller town can beat the best major city.
  const beatTheAnswer = !bestWasPicked && result.errorKm <= result.closestCityErrorKm;

  useEffect(() => {
    headingRef.current?.focus();
  }, [result.round]);

  const rows: [string, string][] = [
    ["Target distance", formatInstructionDistance(result.requestedDistanceKm, unit)],
    ["Actual distance", formatDistance(result.actualDistanceKm, unit)],
    ["Target direction", `${compassPointName(result.instruction.direction)} · ${formatBearing(result.requestedBearing)}`],
    ["Actual direction", `${describeBearing(result.actualBearing)} · ${formatBearing(result.actualBearing)}`],
    ["Off by", `${formatDistance(result.errorKm, unit)} · ${Math.round(result.angularError)}°`],
  ];

  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: reduced ? 0 : 0.25 }}
      aria-labelledby="round-result-heading"
      className="w-full"
    >
      <div className="flex items-end justify-between gap-4 border-b border-line pb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold font-mono uppercase tracking-[0.18em] text-muted">Round {result.round} · You travelled to</p>
          <h2 ref={headingRef} id="round-result-heading" tabIndex={-1} className="mt-1 truncate font-display text-xl font-semibold text-ink outline-none sm:text-2xl">
            {result.guess.name}, <span className="font-normal">{placeName(result.guess, region)}</span>{" "}
            <PlaceFlag city={result.guess} region={region} />
          </h2>
        </div>
        <div className="shrink-0 text-right" aria-live="polite">
          <p className="tabular font-display text-3xl font-semibold leading-none text-ink">
            {result.score}
            <span className="text-base font-normal text-muted"> / 1,000</span>
          </p>
          <p className="mt-1 text-sm font-semibold" style={{ color: RATING_COLOR[result.rating] }}>
            <span aria-hidden>{info.glyph} </span>
            {info.label}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 py-3 text-sm sm:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="tabular truncate font-medium text-ink">{v}</dd>
          </div>
        ))}
        <div className="min-w-0">
          <dt className="text-xs text-muted">Legend</dt>
          <dd className="flex items-center gap-3 text-xs text-ink">
            <span className="flex items-center gap-1"><span aria-hidden className="inline-block size-2.5 rounded-full border-[1.5px] border-signal" /> Target</span>
            <span className="flex items-center gap-1"><span aria-hidden className="inline-block size-2 rotate-45 bg-track" /> You</span>
            <span className="flex items-center gap-1"><span aria-hidden className="leading-none">★</span> Best</span>
          </dd>
        </div>
      </dl>

      <p className="flex items-start gap-2 border-t border-line pt-3 text-sm text-muted">
        <Flag aria-hidden className="mt-0.5 size-4 shrink-0 text-signal-ink" />
        {bestWasPicked ? (
          <span>
            <strong className="font-semibold text-ink">Perfect pick.</strong> {result.guess.name} was the best answer.
          </span>
        ) : beatTheAnswer ? (
          <span>
            <strong className="font-semibold text-ink">Sharp navigating.</strong> {result.guess.name} is even closer than the best major city,{" "}
            {result.closestCity.name} <PlaceFlag city={result.closestCity} region={region} /> ({formatDistance(result.closestCityErrorKm, unit)} from the target).
          </span>
        ) : (
          <span>
            Best answer:{" "}
            <strong className="font-semibold text-ink">
              {result.closestCity.name}, {placeName(result.closestCity, region)} <PlaceFlag city={result.closestCity} region={region} />
            </strong>{" "}
            <span className="tabular">({formatDistance(result.closestCityErrorKm, unit)} from the target)</span>
          </span>
        )}
      </p>

      <button
        type="button"
        onClick={onContinue}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-ink font-semibold text-bg transition-opacity hover:opacity-90"
      >
        {isFinal ? "See your journey" : "Continue Journey"}
        <ArrowRight aria-hidden className="size-4" />
      </button>
    </motion.section>
  );
}
