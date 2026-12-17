"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { STORAGE_KEY, loadData, saveData, storageAvailable, type StoredData } from "@/lib/storage/game-storage";
import type { Settings } from "@/types";

interface StoreValue {
  /** null until LocalStorage has been read on the client (avoids hydration mismatches). */
  data: StoredData | null;
  /**
   * Applies a change as an atomic read-modify-write against the *latest* stored data, so a
   * second tab's progress is never overwritten with a stale copy and rapid repeated actions
   * see each other's results. Return the same object to make no change.
   */
  update: (fn: (prev: StoredData) => StoredData) => void;
  updateSettings: (patch: Partial<Settings>) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

function applyTheme(theme: Settings["theme"]) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<StoredData | null>(null);
  const current = useRef<StoredData | null>(null);
  const persistent = useRef(false);

  useEffect(() => {
    persistent.current = storageAvailable();
    const initial = loadData();
    current.current = initial;
    // Reading LocalStorage must happen after hydration; this is the one-time client sync.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(initial);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const latest = loadData(); // another tab changed something
      current.current = latest;
      setData(latest);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!data) return;
    applyTheme(data.settings.theme);
    if (data.settings.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [data]);

  const update = useCallback((fn: (prev: StoredData) => StoredData) => {
    if (!current.current) return;
    // With working storage, always start from what's on disk (it may include other tabs' writes).
    const latest = persistent.current ? loadData() : current.current;
    const next = fn(latest);
    if (next === latest) return;
    if (persistent.current) saveData(next);
    current.current = next;
    setData(next);
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } })),
    [update],
  );

  const value = useMemo(() => ({ data, update, updateSettings }), [data, update, updateSettings]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
