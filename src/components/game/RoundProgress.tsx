import type { RoundResult } from "@/types";
import { ratingFor } from "@/lib/game/scoring";
import { RATING_COLOR } from "./rating-style";

interface RoundProgressProps {
  results: RoundResult[];
  /** Zero-based index of the round being played (or reviewed). */
  current: number;
  total?: number;
}

/** Five round markers. Completed rounds show colour, a shape glyph and the score, so colour is never the only cue. */
export function RoundProgress({ results, current, total = 5 }: RoundProgressProps) {
  return (
    <ol className="flex items-start justify-center gap-3 sm:gap-4" aria-label="Round progress">
      {Array.from({ length: total }, (_, i) => {
        const r = results[i];
        const isCurrent = !r && i === current;
        const info = r ? ratingFor(r.score) : null;
        const label = r ? `Round ${i + 1}: ${r.score} points, ${info!.label}` : isCurrent ? `Round ${i + 1}: current round` : `Round ${i + 1}: upcoming`;
        return (
          <li key={i} className="flex w-9 flex-col items-center gap-1" aria-label={label} aria-current={isCurrent ? "step" : undefined}>
            <span
              className={`flex size-7 items-center justify-center rounded-full text-[13px] font-semibold leading-none transition-colors ${
                r ? "text-bg" : isCurrent ? "border-2 border-signal text-signal-ink" : "border border-line-strong text-muted"
              }`}
              style={r ? { background: RATING_COLOR[r.rating] } : undefined}
              aria-hidden
            >
              {r ? info!.glyph : i + 1}
            </span>
            <span aria-hidden className={`tabular text-[10px] leading-none ${r ? "text-ink" : "text-transparent"}`}>
              {r ? r.score : "0"}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
