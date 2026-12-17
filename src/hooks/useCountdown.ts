"use client";

import { useEffect, useState } from "react";
import { msUntilNextPuzzle } from "@/lib/game/dates";

/** Milliseconds until the next UTC midnight, ticking every second (null before mount). */
export function useCountdown(): number | null {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setMs(msUntilNextPuzzle());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  return ms;
}
