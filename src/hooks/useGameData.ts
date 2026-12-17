"use client";

import { useEffect, useState } from "react";
import { loadCities } from "@/lib/data/dataset";
import { CityIndex } from "@/lib/geography/nearest-city";
import { CitySearch } from "@/lib/search/city-search";

export type GameData =
  | { status: "loading" }
  | { status: "error"; message: string; retry: () => void }
  | { status: "ready"; index: CityIndex; search: CitySearch };

let cache: { index: CityIndex; search: CitySearch } | null = null;

/** Loads the city dataset once and builds the spatial + search indexes. */
export function useGameData(): GameData {
  const [state, setState] = useState<GameData>(() => (cache ? { status: "ready", ...cache } : { status: "loading" }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (cache) return;
    let cancelled = false;
    loadCities()
      .then((cities) => {
        cache = { index: new CityIndex(cities), search: new CitySearch(cities) };
        if (!cancelled) setState({ status: "ready", ...cache });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load city data",
          retry: () => {
            setState({ status: "loading" });
            setAttempt((a) => a + 1);
          },
        });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return state;
}
