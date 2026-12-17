"use client";

import { useEffect, useRef } from "react";
import { useCountdown } from "@/hooks/useCountdown";
import { formatCountdown } from "@/lib/game/dates";

export function Countdown({ onExpire, label = "Next Compass in" }: { onExpire?: () => void; label?: string }) {
  const ms = useCountdown();
  const fired = useRef(false);
  useEffect(() => {
    if (ms !== null && ms <= 1000 && !fired.current) {
      fired.current = true;
      onExpire?.();
    }
  }, [ms, onExpire]);
  return (
    <div className="text-center">
      <p className="text-[11px] font-semibold font-mono uppercase tracking-[0.18em] text-muted">{label}</p>
      <p className="tabular mt-1 font-display text-3xl font-semibold text-ink" aria-live="off" suppressHydrationWarning>
        {ms === null ? "--:--:--" : formatCountdown(ms)}
      </p>
    </div>
  );
}
