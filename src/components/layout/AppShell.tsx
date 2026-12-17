"use client";

import { useState, type ReactNode } from "react";
import { useStore } from "@/hooks/useStore";
import { Header } from "./Header";
import { HowToPlayModal } from "@/components/modals/HowToPlayModal";
import { StatsModal } from "@/components/modals/StatsModal";
import { SettingsModal } from "@/components/modals/SettingsModal";
import type { StatsFilter } from "@/lib/storage/statistics";

type ModalName = "help" | "stats" | "settings" | null;

const HELP_SEEN_KEY = "compass:help-seen";
/** Fallback when storage is unavailable: show the automatic help once per page load. */
let helpSeenThisLoad = false;

function helpSeen(): boolean {
  if (helpSeenThisLoad) return true;
  try {
    return localStorage.getItem(HELP_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markHelpSeen() {
  helpSeenThisLoad = true;
  try {
    localStorage.setItem(HELP_SEEN_KEY, "1");
  } catch {
    /* storage unavailable — the in-memory flag covers this page load */
  }
}

interface AppShellProps {
  puzzleLabel: string | null;
  /** Shows a "back to today's journeys" link in the header. */
  showBack?: boolean;
  /** Initial statistics filter (the current game's mode). */
  statsFilter?: StatsFilter;
  highlightScore?: number | null;
  children: ReactNode;
}

/** Header + modals shared by the home screen and the game screen. */
export function AppShell({ puzzleLabel, showBack, statsFilter, highlightScore, children }: AppShellProps) {
  const { data: store, updateSettings } = useStore();
  const [modal, setModal] = useState<ModalName>(null);
  const [autoHelpShown, setAutoHelpShown] = useState(false);

  // First-time visitors see How to Play once (not again on every page until they start a game).
  const firstVisit = !!store && store.stats.gamesPlayed === 0 && Object.keys(store.games).length === 0;
  if (firstVisit && !autoHelpShown && !helpSeen()) {
    setAutoHelpShown(true);
    setModal("help");
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Header puzzleLabel={puzzleLabel} showBack={showBack} onHelp={() => setModal("help")} onStats={() => setModal("stats")} onSettings={() => setModal("settings")} />
      <main className="flex-1">{children}</main>
      <HowToPlayModal
        open={modal === "help"}
        onClose={() => {
          markHelpSeen();
          setModal(null);
        }}
      />
      {store && (
        <>
          <StatsModal
            key={String(modal === "stats")}
            open={modal === "stats"}
            onClose={() => setModal(null)}
            stats={store.stats}
            initialFilter={statsFilter ?? {}}
            unit={store.settings.unit}
            highlightScore={highlightScore ?? null}
          />
          <SettingsModal open={modal === "settings"} onClose={() => setModal(null)} settings={store.settings} onChange={updateSettings} />
        </>
      )}
    </div>
  );
}

export function formatPuzzleLabel(puzzleNumber: number, date: string, modeName?: string): string {
  const base =
    puzzleNumber > 0
      ? `No. ${puzzleNumber}`
      : `Preview · ${new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
  return modeName ? `${base} · ${modeName}` : base;
}
