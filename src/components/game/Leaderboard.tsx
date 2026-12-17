"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Region } from "@/types";
import { REGIONS } from "@/types";
import { useAuth } from "@/hooks/useAuth";
import { getSupabase } from "@/lib/supabase/client";
import { fetchLeaderboard, type LeaderboardEntry } from "@/lib/supabase/api";
import { REGION_LABEL } from "@/lib/data/difficulty";
import { addDays, utcToday } from "@/lib/game/dates";
import { MAX_TOTAL_SCORE } from "@/lib/game/scoring";
import { formatScore } from "@/lib/format";
import { AppShell } from "@/components/layout/AppShell";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; entries: LeaderboardEntry[] };

const tab = (active: boolean) => `rounded-sm px-3 py-1.5 font-medium ${active ? "bg-ink text-bg" : "text-muted hover:text-ink"}`;

/** A day's Daily Challenge leaderboard for one region (USA and World are separate). */
export function Leaderboard({ region }: { region: Region }) {
  const { auth, signIn } = useAuth();
  const [today] = useState(() => utcToday());
  const [date, setDate] = useState(today);
  const [load, setLoad] = useState<{ key: string; value: Load } | null>(null);
  const key = `${region}:${date}`;
  const state: Load = load?.key === key ? load.value : { status: "loading" };

  useEffect(() => {
    const pending = getSupabase();
    if (!pending) return;
    let cancelled = false;
    pending
      .then((client) => fetchLeaderboard(client, region, date))
      .then(
        (entries) => !cancelled && setLoad({ key, value: { status: "ready", entries } }),
        () => !cancelled && setLoad({ key, value: { status: "error", message: "Couldn’t load the leaderboard." } }),
      );
    return () => {
      cancelled = true;
    };
  }, [region, date, key]);

  const me = auth.status === "signed-in" ? auth.userId : null;

  let body: React.ReactNode;
  if (auth.status === "disabled") {
    body = <p className="py-10 text-center text-sm text-muted">Leaderboards aren’t available in this build.</p>;
  } else if (state.status === "loading") {
    body = <div className="h-48 animate-pulse rounded-md bg-surface" aria-busy="true" />;
  } else if (state.status === "error") {
    body = <p className="py-10 text-center text-sm text-muted">{state.message}</p>;
  } else if (state.entries.length === 0) {
    body = <p className="py-10 text-center text-sm text-muted">No official scores yet. Be the first.</p>;
  } else {
    body = (
      <ol className="divide-y divide-line border-y border-line">
        {state.entries.map((e, i) => (
          <li key={e.userId} className={`flex items-center gap-3 px-2 py-2.5 ${e.userId === me ? "bg-surface" : ""}`}>
            <span className="tabular w-8 text-right text-sm font-semibold text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate font-medium text-ink">
              {e.displayName}
              {e.userId === me && <span className="font-normal text-muted"> (you)</span>}
            </span>
            <span className="tabular hidden text-xs text-muted sm:inline">{e.roundScores.join(" · ")}</span>
            <span className="tabular w-20 text-right font-semibold text-ink">{formatScore(e.total)}</span>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <AppShell puzzleLabel={`${REGION_LABEL[region].short} · Leaderboard`} showBack>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 pb-16 pt-8">
        <section className="text-center">
          <p className="text-[11px] font-semibold font-mono uppercase tracking-[0.18em] text-muted">Daily Challenge</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink">{REGION_LABEL[region].name} leaderboard</h1>
          <p className="mt-2 text-sm text-muted">Official first attempts only, out of {formatScore(MAX_TOTAL_SCORE)}. Ties go to whoever finished first.</p>
        </section>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Region" className="inline-flex rounded-md border border-line-strong p-0.5 text-sm">
            {REGIONS.map((r) => (
              <Link key={r} href={`/leaderboard/${r}`} aria-current={r === region ? "page" : undefined} className={tab(r === region)}>
                {REGION_LABEL[r].name}
              </Link>
            ))}
          </nav>
          <div role="radiogroup" aria-label="Day" className="inline-flex rounded-md border border-line-strong p-0.5 text-sm">
            {([["Today", today], ["Yesterday", addDays(today, -1)]] as const).map(([name, d]) => (
              <button key={d} type="button" role="radio" aria-checked={date === d} onClick={() => setDate(d)} className={tab(date === d)}>
                {name}
              </button>
            ))}
          </div>
        </div>
        {body}
        {auth.status === "signed-out" && (
          <p className="text-center text-sm text-muted">
            <button type="button" onClick={signIn} className="font-semibold text-ink underline-offset-2 hover:underline">Sign in with Google</button> to post your Daily scores.
          </p>
        )}
      </div>
    </AppShell>
  );
}
