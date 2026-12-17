"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { DISPLAY_NAME_PATTERN } from "@/lib/supabase/api";
import { Modal } from "./Modal";

/**
 * Asks a signed-in player for a leaderboard name once, until they have picked one. The database
 * decides when a name counts as chosen (profiles.name_chosen), so this survives reloads and other
 * devices. Dismissing it keeps the generated default; guest play is unaffected, and the name can
 * be changed later in Settings.
 */
export function DisplayNamePrompt() {
  const { auth, rename } = useAuth();
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const open = auth.status === "signed-in" && auth.nameChosen === false && dismissedFor !== auth.userId;
  const close = () => auth.status === "signed-in" && setDismissedFor(auth.userId);

  return (
    <Modal open={open} onClose={close} title="Choose your leaderboard name">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!DISPLAY_NAME_PATTERN.test(name.trim())) {
            setError("Use 3–20 letters, numbers, spaces, _ or -.");
            return;
          }
          setSaving(true);
          void rename(name).then((err) => {
            setSaving(false);
            setError(err);
          });
        }}
      >
        <p className="text-sm text-muted">
          This is the name shown next to your Daily Challenge scores. It must be unique. You can change it later in Settings.
        </p>
        <label htmlFor="first-display-name" className="block text-sm font-medium">Display name</label>
        <input
          id="first-display-name"
          value={name}
          maxLength={20}
          autoComplete="nickname"
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          aria-invalid={!!error}
          aria-describedby="first-display-name-error"
          className="h-11 w-full rounded-md border border-line-strong bg-bg px-3 text-ink"
        />
        <p id="first-display-name-error" role="alert" className="min-h-5 text-sm text-[var(--rate-lost)]">{error}</p>
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={close} className="text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
            Not now
          </button>
          <button type="submit" disabled={saving || !name.trim()} className="h-11 rounded-md bg-ink px-5 font-semibold text-bg enabled:hover:opacity-90 disabled:opacity-40">
            Save name
          </button>
        </div>
      </form>
    </Modal>
  );
}
