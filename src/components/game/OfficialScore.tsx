"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Trophy } from "lucide-react";
import type { Challenge } from "@/types";
import { useAuth } from "@/hooks/useAuth";
import { getSupabase } from "@/lib/supabase/client";
import { cacheOfficial, cachedOfficial, submitDaily, type OfficialResult } from "@/lib/supabase/api";
import { daysBetween, utcToday } from "@/lib/game/dates";
import { REGION_LABEL } from "@/lib/data/difficulty";
import { formatScore } from "@/lib/format";

type Posting = { status: "idle" } | { status: "posting" } | { status: "done"; result: OfficialResult } | { status: "error"; message: string };

/** The server accepts a Daily on its own UTC date or the day after (a game that spanned midnight). */
function postingOpen(date: string): boolean {
  const age = daysBetween(date, utcToday());
  return age >= 0 && age <= 1;
}

/**
 * Posts a finished Daily to the authoritative scoring function (once per player, region and day)
 * and shows the official result. Guests are offered sign-in; their game stays saved locally and
 * is posted when they return signed in.
 */
export function OfficialScore({ challenge, guesses }: { challenge: Challenge; guesses: number[] }) {
  const { auth, signIn } = useAuth();
  const [posting, setPosting] = useState<Posting>({ status: "idle" });
  const attempted = useRef<string | null>(null);
  const region = REGION_LABEL[challenge.region].name;
  const userId = auth.status === "signed-in" ? auth.userId : null;
  const cached = userId ? cachedOfficial(userId, challenge.date, challenge.region) : null;
  const open = postingOpen(challenge.date);

  useEffect(() => {
    if (!userId || cached || !open || attempted.current === userId) return;
    attempted.current = userId;
    const pending = getSupabase();
    if (!pending) return;
    void (async () => {
      setPosting({ status: "posting" });
      const client = await pending;
      const res = await submitDaily(client, { date: challenge.date, region: challenge.region, guesses, fingerprint: challenge.fingerprint });
      if ("error" in res) {
        setPosting({ status: "error", message: res.message });
        if (res.error === "network") attempted.current = null; // allow a retry on the next render
        return;
      }
      cacheOfficial(userId, challenge.date, challenge.region, res);
      setPosting({ status: "done", result: res });
    })();
  }, [userId, cached, open, challenge, guesses]);

  if (auth.status === "disabled" || auth.status === "loading") return null;

  const result = cached ?? (posting.status === "done" ? posting.result : null);
  let body: React.ReactNode;
  if (result) {
    body = (
      <>
        <p className="font-semibold text-ink">
          Official score: <span className="tabular">{formatScore(result.total)}</span> · Rank #{result.rank} of {result.entries}
        </p>
        <p className="text-muted">
          {result.alreadySubmitted ? "Posted earlier today. " : ""}
          {result.streak > 1 ? `${result.streak}-day ${region} Daily streak.` : "Come back tomorrow to start a streak."}
        </p>
      </>
    );
  } else if (!open) {
    body = <p className="text-muted">Posting for this Daily has closed.</p>;
  } else if (auth.status === "signed-out") {
    body = (
      <>
        <p className="text-ink">Post your score to the {region} Daily leaderboard.</p>
        <p className="text-muted">Optional. Your game is saved in this browser and posts once you sign in.</p>
        <button type="button" onClick={signIn} className="mt-2 h-10 rounded-md bg-ink px-4 font-semibold text-bg hover:opacity-90">
          Sign in with Google
        </button>
      </>
    );
  } else if (posting.status === "error") {
    body = <p className="text-[var(--rate-lost)]">{posting.message}</p>;
  } else {
    body = <p className="text-muted">Posting your official score…</p>;
  }

  return (
    <div className="flex w-full items-start gap-3 rounded-md border border-line p-4 text-sm" aria-live="polite">
      <Trophy aria-hidden className="mt-0.5 size-4 shrink-0 text-signal-ink" />
      <div className="min-w-0 flex-1 space-y-1">
        {body}
        {result && (
          <Link href={`/leaderboard/${challenge.region}`} className="inline-block font-semibold text-ink underline-offset-2 hover:underline">
            View leaderboard
          </Link>
        )}
      </div>
    </div>
  );
}
