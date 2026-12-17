/**
 * Builds the compact, locally bundled geographic datasets used by Compass.
 *
 *   npm run data:build
 *
 * Sources (downloaded into scripts/.cache, never committed):
 *   - GeoNames cities1000, countryInfo, admin1CodesASCII  (CC BY 4.0, https://www.geonames.org)
 *   - Natural Earth 110m admin-0 countries via the world-atlas package (public domain / ISC)
 *
 * Outputs:
 *   - public/data/cities.v1.json        compact city table used by gameplay + search
 *   - public/data/countries-110m.json   TopoJSON world boundaries for the end-of-game map
 *
 * Selection rules (documented in README):
 *   1. Populated places (feature class P) with population >= 50,000
 *   2. All national capitals (PPLC) and seats of government (PPLG), regardless of size
 *   3. "Sparse region" fill: towns >= 10,000 with no selected city within 150 km, towns >= 3,000
 *      with none within 250 km, then first-order administrative seats (PPLA) >= 1,000 with none
 *      within 350 km.
 *      This keeps remote regions (Siberia, the Sahara, the Outback, Arctic Canada) navigable.
 *   Excluded: historical, abandoned, destroyed places and city sub-sections (PPLX).
 *   Each city also records its Wikimedia sitelink count (Wikidata, CC0, matched three ways — see
 *   loadSitelinks) — the base
 *   metric for "major city" — and a "prominence" value: the number of languages GeoNames has a name
 *   for, used to choose recognisable starting cities.
 *   Near-duplicates (same folded name within 25 km) collapse into the more populous entry.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";
import { foldText } from "../src/lib/search/normalize";

const ROOT = path.resolve(import.meta.dirname, "..");
const CACHE = path.join(ROOT, "scripts", ".cache");
const OUT_DIR = path.join(ROOT, "public", "data");

const SOURCES = {
  cities: "https://download.geonames.org/export/dump/cities1000.zip",
  countries: "https://download.geonames.org/export/dump/countryInfo.txt",
  admin1: "https://download.geonames.org/export/dump/admin1CodesASCII.txt",
  alternates: "https://download.geonames.org/export/dump/alternateNamesV2.zip",
  world: "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json",
};

const MIN_POPULATION = 50_000;
const SPARSE_TOWN_MIN_POP = 10_000;
const SPARSE_TOWN_RADIUS_KM = 150;
const SPARSE_SMALL_TOWN_MIN_POP = 3_000;
const SPARSE_SMALL_TOWN_RADIUS_KM = 250;
const SPARSE_SEAT_MIN_POP = 1_000;
const SPARSE_SEAT_RADIUS_KM = 350;
/** Same-name entries this close are usually two GeoNames records for one place, and are collapsed… */
const DUPLICATE_RADIUS_KM = 25;
/** …but across a state/province border only when they are this close (Planaltina GO vs DF are 19 km apart). */
const CROSS_ADMIN_DUPLICATE_RADIUS_KM = 10;
/** Genuinely separate twin cities that sit closer than that across a border. */
const DISTINCT_TWIN_CITIES = new Set([
  4273837, // Kansas City, Kansas (5 km from Kansas City, Missouri)
]);
const ALLOWED_CODES = new Set(["PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPLC", "PPLG", "PPLS", "PPLF", "PPLR", "STLMT"]);

async function download(url: string, file: string): Promise<string> {
  const target = path.join(CACHE, file);
  if (existsSync(target) && statSync(target).size > 0) return target;
  console.log(`↓ ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${url}`);
  writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  return target;
}

interface RawCity {
  id: number;
  name: string;
  ascii: string;
  lat: number;
  lon: number;
  code: string;
  country: string;
  admin1: string;
  pop: number;
}

const R = 6371.0088;
const toRad = (d: number) => (d * Math.PI) / 180;
function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Coarse 2° grid so proximity checks during selection stay fast. */
class Grid {
  private cells = new Map<string, RawCity[]>();
  private key(lat: number, lon: number) {
    return `${Math.floor((lat + 90) / 2)}:${Math.floor((lon + 180) / 2)}`;
  }
  add(c: RawCity) {
    const k = this.key(c.lat, c.lon);
    const list = this.cells.get(k);
    if (list) list.push(c);
    else this.cells.set(k, [c]);
  }
  /** Any member within radiusKm (radius must be < ~800 km for the window below). */
  anyWithin(lat: number, lon: number, radiusKm: number, predicate: (c: RawCity) => boolean = () => true): boolean {
    const latSpan = Math.ceil(radiusKm / 111 / 2) + 1;
    const cosLat = Math.max(Math.cos(toRad(Math.min(89, Math.abs(lat)))), 0.02);
    const lonSpan = Math.min(91, Math.ceil(radiusKm / (111 * cosLat) / 2) + 1);
    const baseLat = Math.floor((lat + 90) / 2);
    const baseLon = Math.floor((lon + 180) / 2);
    for (let i = -latSpan; i <= latSpan; i++) {
      for (let j = -lonSpan; j <= lonSpan; j++) {
        const lonCell = (((baseLon + j) % 180) + 180) % 180;
        const list = this.cells.get(`${baseLat + i}:${lonCell}`);
        if (!list) continue;
        for (const c of list) if (predicate(c) && km(lat, lon, c.lat, c.lon) <= radiusKm) return true;
      }
    }
    return false;
  }
}

const LATIN = /^[\p{Script=Latin}\s'’.\-()]+$/u;
const MAX_ALTERNATES = 6;

interface AltName {
  name: string;
  rank: number;
}

/**
 * Streams alternateNamesV2 (≈700 MB uncompressed) without extracting it to disk and keeps only
 * Latin-script names for selected cities that are English (including historic exonyms such as
 * Bombay or Peking), in one of the country's official languages (München, Roma), or short
 * abbreviations (NYC).
 */
async function loadAlternates(
  zip: string,
  cities: Map<number, RawCity>,
  countryLanguages: Map<string, Set<string>>,
): Promise<{ alternates: Map<number, string[]>; languageCounts: Map<number, number>; wikidata: Map<number, string>; enwiki: Map<number, string> }> {
  const { spawn } = await import("node:child_process");
  const { createInterface } = await import("node:readline");
  const proc = spawn("unzip", ["-p", zip, "alternateNamesV2.txt"]);
  const rl = createInterface({ input: proc.stdout, crlfDelay: Infinity });
  const found = new Map<number, AltName[]>();
  const languages = new Map<number, Set<string>>();
  const wikidata = new Map<number, string>();
  const enwiki = new Map<number, string>();
  for await (const line of rl) {
    const tab = line.indexOf("\t");
    const tab2 = line.indexOf("\t", tab + 1);
    const id = Number(line.slice(tab + 1, tab2));
    const city = cities.get(id);
    if (!city) continue;
    const f = line.split("\t");
    const lang = f[2] ?? "";
    const name = (f[3] ?? "").trim();
    const preferred = f[4] === "1";
    const colloquial = f[6] === "1";
    const historic = f[7] === "1";
    if (lang === "wkdt" && /^Q\d+$/.test(name) && !wikidata.has(id)) wikidata.set(id, name);
    if (lang === "link" && !enwiki.has(id)) {
      const m = /^https?:\/\/en\.wikipedia\.org\/wiki\/(.+)$/.exec(name);
      if (m) {
        try {
          enwiki.set(id, decodeURIComponent(m[1]!).replace(/_/g, " "));
        } catch {
          /* malformed URL — skip */
        }
      }
    }
    // Prominence: how many distinct human languages name this place (a proxy for how widely known it is).
    if (/^[a-z]{2,3}$/.test(lang) && lang !== "abbr") {
      const set = languages.get(id);
      if (set) set.add(lang);
      else languages.set(id, new Set([lang]));
    }
    if (!name || name.length > 32 || !LATIN.test(name) || colloquial) continue;
    let rank: number;
    if (lang === "en") rank = preferred ? 0 : historic ? 3 : 1;
    else if (lang === "abbr") rank = name.length <= 5 ? 4 : 99;
    else if (countryLanguages.get(city.country)?.has(lang) && !historic) rank = preferred ? 2 : 5;
    else continue;
    if (rank > 10) continue;
    const list = found.get(id);
    if (list) list.push({ name, rank });
    else found.set(id, [{ name, rank }]);
  }
  const out = new Map<number, string[]>();
  for (const [id, list] of found) {
    const city = cities.get(id)!;
    const own = new Set([foldText(city.name), foldText(city.ascii)]);
    const seen = new Set<string>();
    const names: string[] = [];
    for (const a of list.sort((x, y) => x.rank - y.rank || x.name.length - y.name.length)) {
      const f = foldText(a.name);
      if (!f || own.has(f) || seen.has(f)) continue;
      seen.add(f);
      names.push(a.name);
      if (names.length >= MAX_ALTERNATES) break;
    }
    if (names.length) out.set(id, names);
  }
  return { wikidata, enwiki, alternates: out, languageCounts: new Map([...languages].map(([id, set]) => [id, set.size])) };
}

const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";
const USER_AGENT = "CompassDatasetBuilder/1.0 (open-source geography game)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs a SPARQL query and returns CSV rows. The query service can time out *after* sending
 * HTTP 200 and append a Java stack trace, so every row is validated and a malformed response is
 * retried rather than silently accepted.
 */
async function sparqlRows(query: string, columns: number): Promise<string[][]> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(WIKIDATA_SPARQL, {
      method: "POST",
      headers: { "User-Agent": USER_AGENT, Accept: "text/csv", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ query }),
    });
    if (res.ok) {
      const lines = (await res.text()).trim().split(/\r?\n/);
      const rows = lines.slice(1).map((l) => l.split(","));
      if (rows.every((r) => r.length === columns && r.every((v) => v.length > 0 && !/\s/.test(v)))) return rows;
      console.warn("  ! truncated SPARQL response, retrying");
    } else {
      await sleep(Number(res.headers.get("retry-after") ?? 5) * 1000);
    }
    await sleep(2000 * (attempt + 1));
  }
  throw new Error("Wikidata SPARQL failed after retries");
}

function readJson<T>(file: string, fallback: T): T {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : fallback;
}

/** Sitelink counts for Wikidata items carrying each GeoNames ID (P1566), queried in batches. */
async function sitelinksByGeonameId(ids: number[]): Promise<Map<number, number>> {
  const file = path.join(CACHE, "sitelinks-by-geonameid.json");
  const cache = readJson<Record<string, number>>(file, {});
  const missing = ids.filter((id) => !(String(id) in cache));
  for (let i = 0; i < missing.length; i += 400) {
    const batch = missing.slice(i, i + 400);
    const rows = await sparqlRows(
      `SELECT ?gn ?links WHERE { VALUES ?gn { ${batch.map((id) => `"${id}"`).join(" ")} } ?item wdt:P1566 ?gn ; wikibase:sitelinks ?links . }`,
      2,
    );
    for (const id of batch) cache[String(id)] = 0;
    for (const [gn, links] of rows) cache[gn!] = Math.max(cache[gn!] ?? 0, Number(links));
    writeFileSync(file, JSON.stringify(cache));
    process.stdout.write(`  GeoNames IDs ${Math.min(i + 400, missing.length)}/${missing.length}\r`);
    await sleep(500);
  }
  return new Map(Object.entries(cache).map(([k, v]) => [Number(k), v]));
}

/** Sitelink counts per Wikidata QID, queried in batches. */
async function sitelinksByQid(qids: string[]): Promise<Map<string, number>> {
  const file = path.join(CACHE, "sitelinks-by-qid.json");
  const cache = readJson<Record<string, number>>(file, {});
  const missing = [...new Set(qids)].filter((q) => !(q in cache));
  for (let i = 0; i < missing.length; i += 400) {
    const batch = missing.slice(i, i + 400);
    const rows = await sparqlRows(`SELECT ?item ?links WHERE { VALUES ?item { ${batch.map((q) => `wd:${q}`).join(" ")} } ?item wikibase:sitelinks ?links . }`, 2);
    for (const q of batch) cache[q] = 0;
    for (const [item, links] of rows) cache[item!.split("/").pop()!] = Number(links);
    writeFileSync(file, JSON.stringify(cache));
    process.stdout.write(`  QIDs ${Math.min(i + 400, missing.length)}/${missing.length}\r`);
    await sleep(500);
  }
  return new Map(Object.entries(cache));
}

/**
 * Resolves English Wikipedia titles to Wikidata QIDs via the Wikipedia API (follows redirects,
 * e.g. an outdated "Kiev" link resolves to Kyiv's item).
 */
async function qidsForEnwikiTitles(titles: string[]): Promise<Map<string, string>> {
  const file = path.join(CACHE, "enwiki-title-qids.json");
  const cache = readJson<Record<string, string>>(file, {});
  const missing = [...new Set(titles)].filter((t) => !(t in cache));
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const url = `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=${encodeURIComponent(batch.join("|"))}`;
    let json: {
      query?: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages?: { title: string; pageprops?: { wikibase_item?: string } }[] };
    } | null = null;
    for (let attempt = 0; attempt < 5 && !json; attempt++) {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (res.ok) json = await res.json();
      else await sleep(Number(res.headers.get("retry-after") ?? 5) * 1000);
    }
    if (!json) throw new Error("Wikipedia API failed");
    const byTitle = new Map((json.query?.pages ?? []).map((p) => [p.title, p.pageprops?.wikibase_item ?? ""]));
    const resolve = (t: string) => {
      let cur = t;
      for (const step of [json!.query?.normalized ?? [], json!.query?.redirects ?? []]) cur = step.find((x) => x.from === cur)?.to ?? cur;
      return byTitle.get(cur) ?? "";
    };
    for (const t of batch) cache[t] = resolve(t);
    if ((i / 50) % 10 === 0) writeFileSync(file, JSON.stringify(cache));
    process.stdout.write(`  Wikipedia titles ${Math.min(i + 50, missing.length)}/${missing.length}\r`);
    await sleep(150);
  }
  writeFileSync(file, JSON.stringify(cache));
  return new Map(Object.entries(cache));
}

/**
 * Wikimedia sitelinks per city — the base metric for "major city". Three independent matches,
 * because Wikidata often attaches a city's GeoNames ID to its municipality item instead:
 *   A. Wikidata items whose GeoNames ID (P1566) is the city's ID
 *   B. the Wikidata item behind the city's English Wikipedia article (GeoNames "link" names)
 *   C. GeoNames' own Wikidata link ("wkdt" names)
 * A city takes the highest count. If B/C resolve several cities to the same item (a district
 * linking to its parent city's article), only the most populous city keeps that item.
 */
async function loadSitelinks(cities: RawCity[], enwiki: Map<number, string>, wkdt: Map<number, string>): Promise<Map<number, number>> {
  console.log("Matching cities to Wikidata…");
  const byGn = await sitelinksByGeonameId(cities.map((c) => c.id));
  const titleQids = await qidsForEnwikiTitles([...enwiki.values()]);
  const candidateQid = new Map<number, string[]>();
  for (const c of cities) {
    const qs = [titleQids.get(enwiki.get(c.id) ?? "") ?? "", wkdt.get(c.id) ?? ""].filter(Boolean);
    if (qs.length) candidateQid.set(c.id, [...new Set(qs)]);
  }
  // Each item belongs to the most populous city claiming it.
  const owner = new Map<string, RawCity>();
  for (const c of [...cities].sort((a, b) => b.pop - a.pop || a.id - b.id)) {
    for (const q of candidateQid.get(c.id) ?? []) if (!owner.has(q)) owner.set(q, c);
  }
  const byQid = await sitelinksByQid([...owner.keys()]);
  const out = new Map<number, number>();
  for (const c of cities) {
    let best = byGn.get(c.id) ?? 0;
    for (const q of candidateQid.get(c.id) ?? []) if (owner.get(q) === c) best = Math.max(best, byQid.get(q) ?? 0);
    out.set(c.id, best);
  }
  console.log(`\nSitelinks found for ${[...out.values()].filter((n) => n > 0).length.toLocaleString()} of ${cities.length.toLocaleString()} cities`);
  return out;
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const zip = await download(SOURCES.cities, "cities1000.zip");
  const txt = path.join(CACHE, "cities1000.txt");
  if (!existsSync(txt)) execFileSync("unzip", ["-o", zip, "-d", CACHE], { stdio: "inherit" });
  const countryFile = await download(SOURCES.countries, "countryInfo.txt");
  const admin1File = await download(SOURCES.admin1, "admin1CodesASCII.txt");
  const worldFile = await download(SOURCES.world, "countries-110m.json");
  const altZip = await download(SOURCES.alternates, "alternateNamesV2.zip");

  // Countries
  const countries = new Map<string, { name: string; continent: string; capital: string }>();
  const countryLanguages = new Map<string, Set<string>>();
  for (const line of readFileSync(countryFile, "utf8").split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const f = line.split("\t");
    const iso = f[0];
    const name = f[4];
    if (!iso || !name) continue;
    countries.set(iso, { name, capital: f[5] ?? "", continent: f[8] ?? "" });
    countryLanguages.set(iso, new Set((f[15] ?? "").split(",").map((l) => l.split("-")[0]!.trim()).filter(Boolean)));
  }

  // Admin1 names
  const admin1Names = new Map<string, string>();
  for (const line of readFileSync(admin1File, "utf8").split("\n")) {
    const [code, name] = line.split("\t");
    if (code && name) admin1Names.set(code, name);
  }

  // Cities
  const raw: RawCity[] = [];
  for (const line of readFileSync(txt, "utf8").split("\n")) {
    if (!line) continue;
    const f = line.split("\t");
    if (f[6] !== "P") continue;
    const code = f[7] ?? "";
    if (!ALLOWED_CODES.has(code)) continue;
    const country = f[8] ?? "";
    if (!countries.has(country)) continue;
    const lat = Number(f[4]);
    const lon = Number(f[5]);
    const pop = Number(f[14] ?? 0);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    raw.push({
      id: Number(f[0]),
      name: f[1] ?? "",
      ascii: f[2] ?? "",
          lat,
      lon,
      code,
      country,
      admin1: f[10] ?? "",
      pop: Number.isFinite(pop) ? pop : 0,
    });
  }
  raw.sort((a, b) => b.pop - a.pop || a.id - b.id);
  console.log(`Parsed ${raw.length.toLocaleString()} populated places`);

  const selected: RawCity[] = [];
  const grid = new Grid();
  const ids = new Set<number>();
  const add = (c: RawCity) => {
    if (ids.has(c.id)) return;
    const folded = foldText(c.name);
    // Collapse near-duplicate entries of the same place. Never across countries (Busia, Kenya vs
    // Busia, Uganda); across a state/province border only when very close; never for known twins.
    if (
      !DISTINCT_TWIN_CITIES.has(c.id) &&
      grid.anyWithin(c.lat, c.lon, DUPLICATE_RADIUS_KM, (o) => {
        if (foldText(o.name) !== folded || o.country !== c.country) return false;
        return o.admin1 === c.admin1 || km(o.lat, o.lon, c.lat, c.lon) <= CROSS_ADMIN_DUPLICATE_RADIUS_KM;
      })
    )
      return;
    ids.add(c.id);
    selected.push(c);
    grid.add(c);
  };

  for (const c of raw) if (c.code === "PPLC" || c.code === "PPLG") add(c);
  for (const c of raw) if (c.pop >= MIN_POPULATION) add(c);
  const core = selected.length;
  for (const c of raw) {
    if (c.pop < SPARSE_TOWN_MIN_POP) break;
    if (!ids.has(c.id) && !grid.anyWithin(c.lat, c.lon, SPARSE_TOWN_RADIUS_KM)) add(c);
  }
  for (const c of raw) {
    if (c.pop < SPARSE_SMALL_TOWN_MIN_POP) break;
    if (!ids.has(c.id) && !grid.anyWithin(c.lat, c.lon, SPARSE_SMALL_TOWN_RADIUS_KM)) add(c);
  }
  for (const c of raw) {
    if (c.pop < SPARSE_SEAT_MIN_POP) break;
    if (c.code === "PPLA" && !ids.has(c.id) && !grid.anyWithin(c.lat, c.lon, SPARSE_SEAT_RADIUS_KM)) add(c);
  }
  console.log(`Selected ${selected.length.toLocaleString()} cities (${core.toLocaleString()} core + ${(selected.length - core).toLocaleString()} sparse-region fill)`);

  console.log("Reading alternate names…");
  const { alternates, languageCounts, wikidata, enwiki } = await loadAlternates(altZip, new Map(selected.map((c) => [c.id, c])), countryLanguages);

  const sitelinks = await loadSitelinks(selected, enwiki, wikidata);

  // Compact tables
  const countryCodes = [...new Set(selected.map((c) => c.country))].sort();
  const countryIndex = new Map(countryCodes.map((c, i) => [c, i]));
  const admin1List: string[] = [];
  const admin1Index = new Map<string, number>();
  const capitalIds = new Set(selected.filter((c) => c.code === "PPLC").map((c) => c.id));

  const cities = selected
    .sort((a, b) => b.pop - a.pop || a.id - b.id)
    .map((c) => {
      const aName = admin1Names.get(`${c.country}.${c.admin1}`);
      let aIdx = -1;
      if (aName) {
        aIdx = admin1Index.get(aName) ?? -1;
        if (aIdx < 0) {
          aIdx = admin1List.length;
          admin1List.push(aName);
          admin1Index.set(aName, aIdx);
        }
      }
      const flags = capitalIds.has(c.id) ? 1 : 0;
      return [
        c.id,
        c.name,
        countryIndex.get(c.country),
        aIdx,
        Math.round(c.lat * 1e4) / 1e4,
        Math.round(c.lon * 1e4) / 1e4,
        c.pop,
        flags,
        (alternates.get(c.id) ?? []).join("|"),
        languageCounts.get(c.id) ?? 0,
        sitelinks.get(c.id) ?? 0,
      ];
    });

  const dataset = {
    version: 1,
    attribution: "City data © GeoNames (https://www.geonames.org), licensed under CC BY 4.0.",
    generatedAt: new Date().toISOString().slice(0, 10),
    countries: countryCodes.map((code) => {
      const c = countries.get(code)!;
      return [code, c.name, c.continent];
    }),
    admin1: admin1List,
    cities,
  };
  const outFile = path.join(OUT_DIR, "cities.v1.json");
  writeFileSync(outFile, JSON.stringify(dataset));
  console.log(`✓ ${path.relative(ROOT, outFile)} (${(statSync(outFile).size / 1024).toFixed(0)} KB)`);

  const worldOut = path.join(OUT_DIR, "countries-110m.json");
  writeFileSync(worldOut, readFileSync(worldFile));
  console.log(`✓ ${path.relative(ROOT, worldOut)} (${(statSync(worldOut).size / 1024).toFixed(0)} KB)`);

  // Coverage report by continent
  const byContinent = new Map<string, number>();
  for (const c of selected) {
    const k = countries.get(c.country)?.continent ?? "?";
    byContinent.set(k, (byContinent.get(k) ?? 0) + 1);
  }
  console.log("Coverage:", Object.fromEntries([...byContinent].sort()));
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
