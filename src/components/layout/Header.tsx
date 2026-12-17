import Link from "next/link";
import { backendEnabled } from "@/lib/supabase/client";
import { ArrowLeft, BarChart3, CircleHelp, Settings, Trophy } from "lucide-react";

interface HeaderProps {
  puzzleLabel: string | null;
  showBack?: boolean;
  onHelp: () => void;
  onStats: () => void;
  onSettings: () => void;
}

function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M12 1v3M12 20v3M1 12h3M20 12h3" stroke="currentColor" strokeWidth="1.4" />
        <path d="M12 5 L14 12 L12 19 L10 12 Z" fill="currentColor" opacity="0.3" />
        <path d="M12 5 L14 12 L10 12 Z" fill="var(--signal)" />
      </svg>
      <span className="font-display text-[1.3rem] font-bold uppercase tracking-[0.12em]">Compass</span>
    </span>
  );
}

const iconBtn = "flex size-10 items-center justify-center rounded-md text-panel-ink/85 hover:bg-white/10 hover:text-panel-ink";

export function Header({ puzzleLabel, showBack, onHelp, onStats, onSettings }: HeaderProps) {
  return (
    <header className="dark-panel border-b border-panel-line bg-panel text-panel-ink">
      <div className="mx-auto grid h-14 max-w-3xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 sm:px-4">
        <div className="flex items-center gap-1">
          {showBack && (
            <Link href="/" className={iconBtn} aria-label="Back to all games">
              <ArrowLeft className="size-5" />
            </Link>
          )}
          <button type="button" onClick={onHelp} className={iconBtn} aria-label="How to play">
            <CircleHelp className="size-5" />
          </button>
        </div>
        <Link href="/" className="flex min-w-0 flex-col items-center leading-none text-panel-ink" aria-label="Compass — all games">
          <Wordmark />
          {puzzleLabel && <span className="tabular mt-0.5 whitespace-nowrap text-[10.5px] font-medium font-mono uppercase tracking-[0.14em] text-signal">{puzzleLabel}</span>}
        </Link>
        <div className="flex items-center justify-end gap-1">
          {backendEnabled && (
            <Link href="/leaderboard/world" className={iconBtn} aria-label="Leaderboards">
              <Trophy className="size-5" />
            </Link>
          )}
          <button type="button" onClick={onStats} className={iconBtn} aria-label="Statistics">
            <BarChart3 className="size-5" />
          </button>
          <button type="button" onClick={onSettings} className={iconBtn} aria-label="Settings">
            <Settings className="size-5" />
          </button>
        </div>
      </div>
    </header>
  );
}
