"use client";

import { animate, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { DistanceUnit } from "@/types";
import { convertDistance, describeBearing } from "@/lib/format";

export interface CompassResultOverlay {
  actualBearing: number;
  actualDistanceKm: number;
  /** Name of the city the player chose. */
  guessName: string;
  /** Best major city for this round, relative to the current city. Omitted when the player picked it. */
  answer?: { name: string; bearing: number; distanceKm: number } | null;
}

/** Five-point star path centred on the origin. */
function starPath(outer: number, inner: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / 5;
    return `${i === 0 ? "M" : "L"}${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
  }).join(" ") + " Z";
}
const STAR = starPath(8.5, 3.6);

/** Places a text label beside a marker, on the side facing away from the dial's centre line. */
function labelFor(p: { x: number; y: number }, dy = 0) {
  const right = p.x >= 0;
  return { x: p.x + (right ? 12 : -12), y: p.y + 4 + dy, anchor: right ? ("start" as const) : ("end" as const) };
}

interface CompassProps {
  /** Requested bearing in degrees; null shows an idle compass. */
  bearing: number | null;
  distanceKm: number | null;
  unit: DistanceUnit;
  result?: CompassResultOverlay | null;
  className?: string;
}

const R_BEZEL_OUTER = 196;
const R_BEZEL_INNER = 182;
const R_LABEL = 160;
const R_PLOT = 140;
const RING_COUNT = 4;
const NICE_STEPS = [25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000];

/** Chooses a ring spacing so the largest plotted distance sits comfortably inside the dial. */
function ringStep(maxKm: number, unit: DistanceUnit): number {
  const maxUnits = convertDistance(maxKm, unit);
  const needed = (maxUnits * 1.22) / RING_COUNT;
  return NICE_STEPS.find((s) => s >= needed) ?? Math.ceil(needed / 1000) * 1000;
}

const polar = (bearing: number, r: number) => {
  const t = (bearing * Math.PI) / 180;
  return { x: r * Math.sin(t), y: -r * Math.cos(t) };
};

const CARDINALS = [
  { label: "N", b: 0 },
  { label: "E", b: 90 },
  { label: "S", b: 180 },
  { label: "W", b: 270 },
];
const INTERCARDINALS = [
  { label: "NE", b: 45 },
  { label: "SE", b: 135 },
  { label: "SW", b: 225 },
  { label: "NW", b: 315 },
];

/** Animates a number towards `target` (spring or tween), rendering plain values so SVG attributes stay simple. */
function useAnimatedNumber(target: number, reduced: boolean | null, opts: { from?: number; wrap?: boolean; spring?: boolean } = {}) {
  const [value, setValue] = useState(reduced ? target : (opts.from ?? target));
  const last = useRef(reduced ? target : (opts.from ?? target));
  useEffect(() => {
    // Rotations take the shortest way round the dial.
    const to = opts.wrap ? last.current + (((target - last.current + 540) % 360) - 180) : target;
    if (reduced) {
      last.current = to;
      setValue(to);
      return;
    }
    const controls = animate(last.current, to, {
      ...(opts.spring ? { type: "spring", stiffness: 70, damping: 14 } : { duration: 0.9, ease: [0.22, 1, 0.36, 1] }),
      onUpdate: (v) => {
        last.current = v;
        setValue(v);
      },
    });
    return () => controls.stop();
  }, [target, reduced, opts.wrap, opts.spring]);
  return value;
}

export function Compass({ bearing, distanceKm, unit, result, className }: CompassProps) {
  const reduced = useReducedMotion();
  const active = bearing !== null && distanceKm !== null;
  const maxKm = Math.max(distanceKm ?? 1000, result?.actualDistanceKm ?? 0, result?.answer?.distanceKm ?? 0);
  const step = ringStep(maxKm, unit);
  const scaleUnits = step * RING_COUNT;
  const radiusFor = (km: number) => Math.min(R_PLOT * 1.03, (convertDistance(km, unit) / scaleUnits) * R_PLOT);

  const targetR = active ? radiusFor(distanceKm) : 0;
  const angle = useAnimatedNumber(bearing ?? 0, reduced, { wrap: true, spring: true });
  const arrowLen = useAnimatedNumber(active ? Math.max(0, targetR - 13) : 0, reduced, { from: 0 });
  const targetDistR = useAnimatedNumber(targetR, reduced, { from: 0 });

  const guessR = result ? radiusFor(result.actualDistanceKm) : 0;
  const guessAngle = useAnimatedNumber(result ? result.actualBearing : (bearing ?? 0), reduced, { wrap: true, spring: true });
  const guessLen = useAnimatedNumber(result ? guessR : 0, reduced, { from: 0 });

  const target = active ? polar(bearing, targetR) : null;
  const guess = result ? polar(result.actualBearing, guessR) : null;
  const answer = result?.answer ? polar(result.answer.bearing, radiusFor(result.answer.distanceKm)) : null;
  const guessLabel = guess ? labelFor(guess) : null;
  // Nudge the answer label if it would sit on top of the player's label.
  let answerLabel = answer ? labelFor(answer) : null;
  if (answerLabel && guessLabel && answerLabel.anchor === guessLabel.anchor && Math.abs(answerLabel.y - guessLabel.y) < 13 && Math.abs(answerLabel.x - guessLabel.x) < 90) {
    answerLabel = labelFor(answer!, answerLabel.y >= guessLabel.y ? 13 - (answerLabel.y - guessLabel.y) : -13 - (answerLabel.y - guessLabel.y));
  }
  // Ring labels sit on the axis opposite the arrow so they never collide with it.
  const labelAxis = ((bearing ?? 0) + 180 + 12) % 360;

  const label = active
    ? `Compass pointing ${describeBearing(bearing)}, ${Math.round(convertDistance(distanceKm, unit))} ${unit} from your current city` +
      (result ? `. ${result.guessName} lies ${describeBearing(result.actualBearing)}, ${Math.round(convertDistance(result.actualDistanceKm, unit))} ${unit} away.` : "") +
      (result?.answer ? ` The best answer, ${result.answer.name}, lies ${describeBearing(result.answer.bearing)}, ${Math.round(convertDistance(result.answer.distanceKm, unit))} ${unit} away.` : "")
    : "Compass";

  return (
    <svg viewBox="-200 -200 400 400" className={className} role="img" aria-label={label}>
      <title>{label}</title>
      {/* Bezel */}
      <circle r={(R_BEZEL_OUTER + R_BEZEL_INNER) / 2} fill="none" stroke="var(--panel)" strokeWidth={R_BEZEL_OUTER - R_BEZEL_INNER} />
      <circle r={R_BEZEL_OUTER} fill="none" stroke="var(--panel-line)" strokeWidth={1} />
      <circle r={R_BEZEL_INNER} fill="var(--bg)" stroke="var(--panel)" strokeWidth={1.25} />
      {Array.from({ length: 120 }, (_, i) => {
        const b = i * 3;
        const cardinal = b % 90 === 0;
        const major = b % 15 === 0;
        const len = cardinal ? 11 : major ? 7 : 3.5;
        const p1 = polar(b, R_BEZEL_INNER);
        const p2 = polar(b, R_BEZEL_INNER - len);
        return (
          <line
            key={b}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={cardinal ? "var(--ink)" : "var(--muted)"}
            strokeWidth={cardinal ? 1.6 : major ? 1 : 0.6}
            strokeOpacity={cardinal || major ? 1 : 0.7}
          />
        );
      })}
      {Array.from({ length: 12 }, (_, i) => i * 30)
        .filter((b) => b % 90 !== 0)
        .map((b) => {
          const p = polar(b, (R_BEZEL_OUTER + R_BEZEL_INNER) / 2);
          return (
            <text key={b} x={p.x} y={p.y} transform={`rotate(${b} ${p.x} ${p.y})`} textAnchor="middle" dominantBaseline="central" fontSize={7} fill="var(--panel-muted)" fontFamily="var(--font-mono)" letterSpacing={0.5}>
              {String(b).padStart(3, "0")}
            </text>
          );
        })}

      {/* Crosshairs: solid on the cardinal axes, dashed on the diagonals */}
      <g>
        {[0, 45, 90, 135].map((b) => {
          const p = polar(b, R_PLOT);
          const cardinal = b % 90 === 0;
          return (
            <line
              key={b}
              x1={-p.x}
              y1={-p.y}
              x2={p.x}
              y2={p.y}
              stroke="var(--line-strong)"
              strokeWidth={cardinal ? 0.7 : 0.5}
              strokeDasharray={cardinal ? undefined : "2 4"}
              opacity={cardinal ? 0.9 : 0.7}
            />
          );
        })}
      </g>

      {/* Distance rings */}
      {Array.from({ length: RING_COUNT }, (_, i) => {
        const r = (R_PLOT * (i + 1)) / RING_COUNT;
        const p = polar(labelAxis, r);
        return (
          <g key={i}>
            <circle r={r} fill="none" stroke="var(--line-strong)" strokeWidth={i === RING_COUNT - 1 ? 0.9 : 0.6} strokeDasharray={i === RING_COUNT - 1 ? undefined : "1.5 3"} />
            {active && (
              <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize={7} fill="var(--muted)" fontFamily="var(--font-mono)" paintOrder="stroke" stroke="var(--bg)" strokeWidth={3}>
                {(step * (i + 1)).toLocaleString("en-US")}
                {i === RING_COUNT - 1 ? ` ${unit}` : ""}
              </text>
            )}
          </g>
        );
      })}

      {/* Direction labels */}
      {CARDINALS.map(({ label: l, b }) => {
        const p = polar(b, R_LABEL);
        return (
          <text key={l} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize={18} fontFamily="var(--font-display)" fontWeight={700} fill={l === "N" ? "var(--signal-ink)" : "var(--ink)"}>
            {l}
          </text>
        );
      })}
      {INTERCARDINALS.map(({ label: l, b }) => {
        const p = polar(b, R_LABEL + 2);
        return (
          <text key={l} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize={8.5} fontFamily="var(--font-mono)" fontWeight={500} letterSpacing={0.5} fill="var(--muted)">
            {l}
          </text>
        );
      })}

      {/* Error link between intended target and the player's city */}
      {result && target && guess && (
        <motion.line
          x1={target.x}
          y1={target.y}
          x2={guess.x}
          y2={guess.y}
          stroke="var(--ink)"
          strokeWidth={1}
          strokeDasharray="3 3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.55 }}
          transition={{ delay: reduced ? 0 : 0.8, duration: 0.3 }}
        />
      )}

      {/* Requested heading */}
      {active && (
        <g transform={`rotate(${angle})`}>
          <line x1={0} y1={0} x2={0} y2={-arrowLen} stroke="var(--signal)" strokeWidth={3.5} strokeLinecap="round" />
          <path transform={`translate(0 ${-arrowLen})`} d="M0 -12 L-7 4 L0 0 L7 4 Z" fill="var(--signal)" />
          <g transform={`translate(0 ${-targetDistR})`}>
            <circle r={9} fill="none" stroke="var(--signal)" strokeWidth={1.5} />
            <circle r={15} fill="none" stroke="var(--signal)" strokeWidth={0.75} strokeDasharray="2 3" />
            <line x1={-20} x2={-11} stroke="var(--signal)" strokeWidth={1} />
            <line x1={11} x2={20} stroke="var(--signal)" strokeWidth={1} />
          </g>
        </g>
      )}

      {/* Actual heading (results only) */}
      {result && (
        <g transform={`rotate(${guessAngle})`}>
          <line x1={0} y1={0} x2={0} y2={-guessLen} stroke="var(--track)" strokeWidth={2.5} strokeLinecap="round" />
          <g transform={`translate(0 ${-guessLen})`}>
            <rect x={-6.5} y={-6.5} width={13} height={13} transform="rotate(45)" fill="var(--track)" stroke="var(--bg)" strokeWidth={2} />
          </g>
        </g>
      )}

      {/* Labels + best answer (fade in once the arrow has settled) */}
      {result && guess && guessLabel && (
        <motion.g initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : 0.9, duration: 0.3 }}>
          {answer && answerLabel && result.answer && (
            <>
              <path transform={`translate(${answer.x} ${answer.y})`} d={STAR} fill="var(--ink)" stroke="var(--bg)" strokeWidth={1.5} strokeLinejoin="round" />
              <text x={answerLabel.x} y={answerLabel.y} textAnchor={answerLabel.anchor} fontSize={11} fontWeight={600} fill="var(--ink)" paintOrder="stroke" stroke="var(--bg)" strokeWidth={3.5} strokeLinejoin="round">
                {result.answer.name}
              </text>
            </>
          )}
          <text x={guessLabel.x} y={guessLabel.y} textAnchor={guessLabel.anchor} fontSize={11} fontWeight={600} fill="var(--track-ink)" paintOrder="stroke" stroke="var(--bg)" strokeWidth={3.5} strokeLinejoin="round">
            {result.guessName}
            {!result.answer ? " ★" : ""}
          </text>
        </motion.g>
      )}

      {/* Current city */}
      <circle r={9} fill="var(--bg)" stroke="var(--ink)" strokeWidth={1.5} />
      <circle r={3.5} fill="var(--ink)" />
    </svg>
  );
}
