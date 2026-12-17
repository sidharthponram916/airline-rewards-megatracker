import type { City } from "@/types";
import { foldText } from "./normalize";

/** Common alternative country names used when a query includes a country qualifier. */
const COUNTRY_ALIASES: Record<string, string[]> = {
  US: ["usa", "us", "united states of america", "america"],
  GB: ["uk", "britain", "great britain", "england", "scotland", "wales", "northern ireland"],
  AE: ["uae", "emirates"],
  KR: ["south korea", "korea"],
  KP: ["north korea"],
  CZ: ["czech republic"],
  CI: ["cote d ivoire"],
  MM: ["burma"],
  NL: ["holland", "the netherlands"],
  RU: ["russian federation"],
  CD: ["drc", "dr congo", "congo kinshasa"],
  CG: ["congo brazzaville"],
  TR: ["turkiye"],
  SZ: ["swaziland"],
  MK: ["macedonia"],
  CV: ["cape verde"],
  TL: ["east timor"],
  VA: ["vatican"],
  PS: ["palestine"],
  TW: ["taiwan"],
  IR: ["persia"],
};

interface Entry {
  city: City;
  name: string;
  keys: string[];
  country: string[];
  rank: number;
}

export interface SearchResult {
  city: City;
  /** Alternate name that matched, when the canonical name did not. */
  matchedAlias: string | null;
}

/**
 * Fast in-memory city search. Matching is case-, accent- and punctuation-insensitive, covers
 * alternate names, and accepts an optional country/region qualifier after a comma or space
 * ("paris, tx", "portland maine", "san jose costa rica").
 */
export class CitySearch {
  private readonly entries: Entry[];

  constructor(cities: readonly City[]) {
    this.entries = cities.map((city) => {
      const name = foldText(city.name);
      const country = [foldText(city.countryName), city.countryCode.toLowerCase(), ...(COUNTRY_ALIASES[city.countryCode] ?? [])];
      if (city.admin1) country.push(foldText(city.admin1));
      return {
        city,
        name,
        keys: city.alternateNames.map(foldText),
        country,
        // Fame (sitelinks) matters more than raw population when names collide.
        rank: Math.log10(Math.max(city.population, 10)) + city.sitelinks / 40 + (city.isCapital ? 0.6 : 0),
      };
    });
  }

  search(query: string, limit = 8, filter?: (city: City) => boolean): SearchResult[] {
    const raw = query.trim();
    if (!raw) return [];
    const parts = raw.split(",").map(foldText).filter(Boolean);
    const full = parts.join(" ");
    if (!full) return [];

    const scored: { entry: Entry; score: number; alias: string | null }[] = [];
    for (const entry of this.entries) {
      if (filter && !filter(entry.city)) continue;
      let best = this.matchScore(entry, parts[0] ?? full, parts.slice(1).join(" "));
      if (parts.length === 1 && best.score === 0) {
        // Try splitting "portland maine" into city + qualifier at each space.
        const words = full.split(" ");
        for (let i = words.length - 1; i > 0 && best.score === 0; i--) {
          best = this.matchScore(entry, words.slice(0, i).join(" "), words.slice(i).join(" "));
          if (best.score > 0) best.score -= 5;
        }
      }
      if (best.score > 0) scored.push({ entry, score: best.score + entry.rank, alias: best.alias });
    }
    scored.sort((a, b) => b.score - a.score || b.entry.city.population - a.entry.city.population);
    return scored.slice(0, limit).map(({ entry, alias }) => ({ city: entry.city, matchedAlias: alias }));
  }

  private matchScore(entry: Entry, q: string, qualifier: string): { score: number; alias: string | null } {
    if (qualifier && !entry.country.some((c) => c.startsWith(qualifier))) return { score: 0, alias: null };
    const nameScore = scoreKey(entry.name, q);
    let aliasScore = 0;
    let alias: string | null = null;
    entry.keys.forEach((k, i) => {
      const s = scoreKey(k, q) - 2;
      if (s > aliasScore) {
        aliasScore = s;
        alias = entry.city.alternateNames[i] ?? null;
      }
    });
    if (nameScore >= aliasScore) return { score: nameScore, alias: null };
    return { score: aliasScore, alias };
  }
}

function scoreKey(key: string, q: string): number {
  if (key === q) return 30;
  if (key.startsWith(q)) return 20;
  if (key.includes(` ${q}`)) return 12;
  if (q.length >= 3 && key.includes(q)) return 6;
  return 0;
}
