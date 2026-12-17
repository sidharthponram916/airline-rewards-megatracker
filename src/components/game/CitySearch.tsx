"use client";

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { MapPin, Search, X } from "lucide-react";
import type { City, Region } from "@/types";
import type { CitySearch as CitySearchIndex } from "@/lib/search/city-search";
import { PlaceFlag } from "./PlaceFlag";

interface CitySearchProps {
  search: CitySearchIndex;
  visited: ReadonlySet<number>;
  selected: City | null;
  onSelect: (city: City | null) => void;
  /** Called when Enter is pressed with a city already selected. */
  onSubmit: () => void;
  disabled?: boolean;
  /** Restricts which cities can be found (e.g. USA mode). */
  filter?: (city: City) => boolean;
  placeholder?: string;
  /** USA mode labels cities by state instead of country. */
  region?: Region;
}

function regionLabel(city: City, region: Region): string {
  if (region === "usa") return city.admin1 ?? city.countryName;
  return city.admin1 && city.admin1 !== city.name ? `${city.admin1}, ${city.countryName}` : city.countryName;
}

export function CitySearch({ search, visited, selected, onSelect, onSubmit, disabled, filter, placeholder = "Search for a city…", region = "world" }: CitySearchProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const listId = `${id}-list`;

  const results = useMemo(() => (selected ? [] : search.search(deferred, 8, filter)), [search, deferred, selected, filter]);
  const showList = open && !selected && query.trim().length > 0;

  // Reset the highlighted option whenever the result set changes.
  const [prevResults, setPrevResults] = useState(results);
  if (prevResults !== results) {
    setPrevResults(results);
    setActive(Math.max(0, results.findIndex((r) => !visited.has(r.city.id))));
  }

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (city: City) => {
    if (visited.has(city.id)) return;
    onSelect(city);
    setQuery(city.name);
    setOpen(false);
  };

  const clear = () => {
    onSelect(null);
    setQuery("");
    setOpen(false);
    inputRef.current?.focus();
  };

  const move = (dir: 1 | -1) => {
    if (!results.length) return;
    let i = active;
    for (let n = 0; n < results.length; n++) {
      i = (i + dir + results.length) % results.length;
      if (!visited.has(results[i]!.city.id)) break;
    }
    setActive(i);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Home" && showList) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End" && showList) {
      e.preventDefault();
      setActive(results.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (selected) {
        onSubmit();
      } else if (query.trim()) {
        // If the deferred results haven't caught up with fast typing, search synchronously.
        if (deferred === query) {
          if (results[active]) choose(results[active]!.city);
        } else {
          const first = search.search(query, 8, filter).find((r) => !visited.has(r.city.id));
          if (first) choose(first.city);
        }
      }
    } else if (e.key === "Escape") {
      if (showList) setOpen(false);
      else if (selected || query) clear();
    } else if (e.key === "Backspace" && selected) {
      e.preventDefault();
      clear();
    }
  };

  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor={`${id}-input`} className="sr-only">
        Search for a city
      </label>
      <div
        className={`flex items-center gap-2 border bg-bg px-3 transition-colors ${
          selected ? "border-signal" : "border-line-strong focus-within:border-ink"
        } rounded-md`}
      >
        {selected ? (
          <PlaceFlag city={selected} region={region} className="text-lg leading-none" />
        ) : (
          <Search aria-hidden className="size-4 shrink-0 text-muted" />
        )}
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && results[active] ? `${id}-opt-${active}` : undefined}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint={selected ? "go" : "search"}
          disabled={disabled}
          placeholder={placeholder}
          value={query}
          readOnly={!!selected}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted/80 focus-visible:outline-none"
        />
        {selected && (
          <span className="hidden truncate text-sm text-muted sm:inline">{regionLabel(selected, region)}</span>
        )}
        {(selected || query) && !disabled && (
          <button type="button" onClick={clear} className="-mr-1 rounded-sm p-1.5 text-muted hover:text-ink" aria-label="Clear selection">
            <X className="size-4" />
          </button>
        )}
      </div>
      <p id={`${id}-hint`} className="sr-only">
        Type to search, use the arrow keys to choose a city, then press Enter. Press Enter again to travel.
      </p>

      {showList && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Matching cities"
          className="absolute inset-x-0 bottom-full z-30 mb-1.5 max-h-[min(22rem,45dvh)] overflow-y-auto overscroll-contain rounded-md border border-line-strong bg-bg py-1 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.35)]"
        >
          {results.length === 0 && (
            <li className="px-3 py-3 text-sm text-muted" role="presentation">
              {region === "usa"
                ? "No matching cities. Try another spelling, or add a state (e.g. “Portland, Maine”)."
                : "No matching cities. Try another spelling, or add a country (e.g. “Valencia, Venezuela”)."}
            </li>
          )}
          {results.map(({ city, matchedAlias }, i) => {
            const used = visited.has(city.id);
            return (
              <li
                key={city.id}
                id={`${id}-opt-${i}`}
                data-index={i}
                role="option"
                aria-selected={i === active}
                aria-disabled={used}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(city)}
                onMouseMove={() => !used && setActive(i)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${used ? "cursor-not-allowed opacity-45" : ""} ${
                  i === active && !used ? "bg-surface" : ""
                }`}
              >
                <PlaceFlag city={city} region={region} className="text-xl leading-none" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">
                    {city.name}
                    {matchedAlias && <span className="font-normal text-muted"> · {matchedAlias}</span>}
                  </span>
                  <span className="block truncate text-xs text-muted">{regionLabel(city, region)}</span>
                </span>
                {used && (
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <MapPin aria-hidden className="size-3" /> Visited
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
