"use client";

import { useState } from "react";
import type { Settings } from "@/types";
import { useAuth } from "@/hooks/useAuth";
import { Modal } from "./Modal";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <span id={`seg-${label}`} className="font-medium">{label}</span>
      <div role="radiogroup" aria-labelledby={`seg-${label}`} className="inline-flex rounded-md border border-line-strong p-0.5 text-sm">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={`rounded-sm px-3 py-1.5 font-medium ${value === v ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Optional Google account: only needed to post Daily scores to the leaderboards. */
function Account() {
  const { auth, signIn, signOut, rename } = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  if (auth.status === "disabled" || auth.status === "loading") return null;
  if (auth.status === "signed-out") {
    return (
      <div className="flex items-center justify-between gap-4 py-4">
        <span>
          <span className="block font-medium">Account</span>
          <span className="block text-sm text-muted">Optional — only needed to post Daily scores.</span>
        </span>
        <button type="button" onClick={signIn} className="h-10 shrink-0 rounded-md bg-ink px-4 text-sm font-semibold text-bg hover:opacity-90">
          Sign in with Google
        </button>
      </div>
    );
  }
  const value = name ?? auth.displayName ?? "";
  return (
    <form
      className="space-y-2 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        void rename(value).then((err) => setMessage(err ?? "Saved."));
      }}
    >
      <label htmlFor="display-name" className="block font-medium">Leaderboard name</label>
      <div className="flex gap-2">
        <input
          id="display-name"
          value={value}
          maxLength={20}
          onChange={(e) => {
            setName(e.target.value);
            setMessage(null);
          }}
          className="h-10 min-w-0 flex-1 rounded-md border border-line-strong bg-bg px-3 text-ink"
        />
        <button type="submit" className="h-10 rounded-md bg-ink px-4 text-sm font-semibold text-bg hover:opacity-90">Save</button>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted" aria-live="polite">{message}</span>
        <button type="button" onClick={signOut} className="text-muted underline-offset-2 hover:text-ink hover:underline">Sign out</button>
      </div>
    </form>
  );
}

export function SettingsModal({ open, onClose, settings, onChange }: SettingsModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Settings">
      <div className="divide-y divide-line">
        <Segmented label="Distance units" value={settings.unit} options={[["km", "Kilometres"], ["mi", "Miles"]]} onChange={(unit) => onChange({ unit })} />
        <Segmented label="Theme" value={settings.theme} options={[["system", "Auto"], ["light", "Light"], ["dark", "Dark"]]} onChange={(theme) => onChange({ theme })} />
        <Account />
        <div className="space-y-2 py-4 text-sm text-muted">
          <p>Animations follow your system’s reduced-motion setting.</p>
          <p>
            City data ©{" "}
            <a className="underline underline-offset-2 hover:text-ink" href="https://www.geonames.org" target="_blank" rel="noreferrer">GeoNames</a>, licensed under{" "}
            <a className="underline underline-offset-2 hover:text-ink" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Map
            boundaries from{" "}
            <a className="underline underline-offset-2 hover:text-ink" href="https://www.naturalearthdata.com" target="_blank" rel="noreferrer">Natural Earth</a> (public domain).
          </p>
          <p>Your progress and statistics are stored in this browser. Posted Daily scores are stored with your account.</p>
        </div>
      </div>
    </Modal>
  );
}
