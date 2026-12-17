# Compass

**How well can you navigate the world without a map?**

Compass is a geography game with two regions (**World** and **USA**) and two playable modes.
Each game is five rounds. Every round gives you a compass direction and a distance from your current
city, and you pick the city you think lies closest to that spot. Your pick becomes your next
starting point, so errors build up over the journey. There is no map until the journey is over.

- **Daily Challenge:** one official puzzle per region per UTC day, the same for everyone, with
  **one attempt**. Signed-in players post their score to a daily leaderboard and keep a streak.
- **Classic:** unlimited random games. Choose a difficulty; your personal bests are kept per
  region and difficulty.
- **Competitive** (ranked 1v1) and **Party** (private lobbies) are reserved in the data model and
  hub (`src/lib/modes.ts`, `GameType`) but not built yet.

USA and World are independent in every mode, with separate leaderboards and streaks.

- Next.js (App Router, static export) · TypeScript (strict) · Tailwind CSS v4 · Framer Motion · Lucide · d3-geo
- **Hosting:** Cloudflare Pages (static site, CDN, datasets). **Backend:** Supabase (Google sign-in,
  Postgres, one Edge Function). See "Backend and deployment".
- **Guests need nothing:** gameplay, autocomplete, Classic and your stats all run in the browser
  and are stored in LocalStorage. An account is only needed to post Daily scores.

## Getting started

```bash
npm install
npm run dev            # http://localhost:3000
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Static export into `out/` |
| `npm run serve:static` | Serves `out/` locally (port 3123) |
| `npm run edge:build` | Bundles the scoring engine + dataset for the Edge Function |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript rules) |
| `npm test` | Vitest unit tests (geometry, scoring, generator sweep, engine, storage, search, dataset) |
| `npm run test:e2e` | Playwright end-to-end tests on desktop Chrome and a mobile viewport (builds the static export and serves it on port 3123) |
| `npm run data:build` | Rebuilds the bundled datasets from the original sources (see below) |

Requires Node ≥ 20.15. On Node versions older than 20.19, `package.json` pins `magic-string` to
0.30.x with `overrides`, because newer versions are ESM-only. You can remove that override on
Node 22+. Before the first e2e run, install the browser with `npx playwright install chromium`.

### Configuration

| Env var | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `compass.example` | URL printed at the bottom of shared results |
| `NEXT_PUBLIC_PUZZLE_EPOCH` | `2027-01-01` | UTC date of puzzle #1 (use the same value when running `edge:build`) |
| `NEXT_PUBLIC_SUPABASE_URL` | unset | Supabase project URL. With it and the key below unset, the app runs guest-only |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | unset | Supabase anon/publishable key (public by design; row-level security protects data) |

Copy `.env.example` to `.env.local` for local development.

Dates before the epoch are playable as **preview** puzzles, labelled "Preview · <date>" instead of
a puzzle number.

## Project layout

```text
src/
  app/                 layout, hub (/), /daily/[region], /classic/[region], /leaderboard/[region]
  components/
    game/              Hub, GameApp, Compass (SVG), CitySearch (combobox), RoundProgress, NavigationInstruction,
                       RoundResult, JourneySummary, OfficialScore, Leaderboard, PlaceFlag, JourneyMap (lazy-loaded),
                       ShareButton, Countdown
    layout/            AppShell (header + modals), Header
    modals/            How to play, Statistics (histogram), Settings (units, theme, account)
  hooks/               useStore (persistent store), useGame (Daily/Classic), useAuth, useGameData, useCountdown
  lib/
    geography/         distance, bearing, destination, normalisation, nearest-city index
    game/              seeded-random, challenge-generator, scoring, game-engine, dates, share
    official/          score-daily: authoritative Daily scoring, shared with the Edge Function
    supabase/          lazy browser client, API helpers (submit, leaderboard, display name)
    modes.ts           game types (daily, classic, competitive, party) and labels
    storage/           versioned LocalStorage schema, statistics & streaks
    search/            text folding and city search
    data/              dataset loader, major cities, difficulty tiers & answer pools, US outline, flags
  types/               shared interfaces
supabase/
  migrations/          Postgres schema, row-level security, submit_daily_result()
  functions/           submit-daily Edge Function (+ generated _shared/scoring.mjs)
scripts/               build-dataset.ts, build-edge.mts, serve-static.mjs
tests/unit, tests/e2e
public/data/           cities.v1.json, countries-110m.json
public/flags/us/       US state flag images
public/_redirects, _headers   Cloudflare Pages rules
```

The game engine (`src/lib/game/game-engine.ts`) has no React dependency. It is a small state
machine (`not-started → guessing → round-result → … → completed`) that throws a `GameError` on any
invalid transition, a duplicate submission, an unknown city or a revisit. Only the player's
guesses are persisted. Round results, scores and the intended route are recomputed from the
challenge each time, so stored data stays small and can't be tampered with in a way that
contradicts the puzzle.

## Geographic data and attribution

- **Cities:** [GeoNames](https://www.geonames.org) `cities1000`, `countryInfo`,
  `admin1CodesASCII` and `alternateNamesV2`, licensed under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Attribution is shown in the Settings
  dialog and embedded in the dataset file.
- **City fame metric:** [Wikidata](https://www.wikidata.org) sitelink counts (CC0), matched by
  GeoNames ID (P1566) or GeoNames' own Wikidata links.
- **Boundaries:** [Natural Earth](https://www.naturalearthdata.com) 1:110m admin-0 countries
  (public domain), via the [world-atlas](https://github.com/topojson/world-atlas) TopoJSON package
  (ISC).

`npm run data:build` downloads the sources into `scripts/.cache/` (gitignored, about 220 MB, mostly
the alternate-names archive, which is streamed rather than unzipped). Wikidata sitelinks come
from one bulk SPARQL query plus a few batched follow-up queries, all cached. The script writes:

- `public/data/cities.v1.json`: about 12,100 cities, 775 KB raw / about 355 KB gzipped
- `public/data/countries-110m.json`: about 105 KB

Which cities are included:

1. Populated places with population ≥ 50,000.
2. Every national capital and seat of government, whatever its size (e.g. Vaduz, Funafuti, Nuuk).
3. Sparse-region fill, so remote areas stay navigable: towns ≥ 10,000 with no selected city
   within 150 km, then towns ≥ 3,000 with none within 250 km, then first-order administrative
   seats ≥ 1,000 with none within 350 km.
4. Near-duplicates (the same folded name within 25 km) are merged into one entry.
5. Excluded: historical, abandoned and destroyed places, and city sections (`PPLX`).

Each city stores its ID, name, country, Wikimedia sitelink count, first-level region (state/province), coordinates (4
decimal places), population, a capital flag, up to 6 alternate names and a **prominence** value.
Alternate names come from tagged entries: English (including historic exonyms such as Bombay and
Saigon), the country's official languages (München, Lisboa) and short abbreviations (NYC).
Prominence is the number of languages GeoNames has a name in, used as a stand-in for how well
known a place is. No coordinates or populations are invented or edited by hand.

## What counts as a major city

**Base metric: Wikimedia sitelinks.** This is the number of Wikipedia language editions (plus a
few sister projects) with a page about the place, and it's a standard measure of how widely known
something is. Population alone doesn't work because GeoNames counts districts and
prefecture-level "cities" separately: Pudong, Weifang and Zibo all have millions of people, but
few players know them.

```ts
// src/lib/data/major-cities.ts
MAJOR_CITY_MIN_SITELINKS = 98   // ≈1,060 cities including capitals
isMajor = sitelinks >= 98 || isNationalCapital
```

Major cities are the **World · Medium** answer pool; Easy and Hard use smaller and larger pools
(see "Difficulty"). Guesses can be **any** city in the region and are scored the same way. A
well-placed small town that beats the best pool city earns the extra points, and the result screen
says so.

Wikipedia coverage leans towards Europe. Starting cities are picked continent-first, so puzzles
begin all over the world.

**How sitelinks are matched to cities.** `scripts/build-dataset.ts` takes the highest count found
by three routes: GeoNames ID (Wikidata property P1566, queried in batches of 400), the city's
English Wikipedia link from GeoNames alternate names (title → QID through the Wikipedia API,
following redirects), and GeoNames' own Wikidata links. If two cities resolve to the same Wikidata
item, the more populous one keeps it. Every SPARQL response is validated row by row, because
Wikidata can time out mid-response and still return HTTP 200. An earlier build was hit by exactly
that, which silently gave cities like Rabat and Hong Kong zero sitelinks. Results are cached in
`scripts/.cache/`.

## Difficulty: starting cities

Difficulty sets how recognisable the **starting city** is. The **answers are the same at every
difficulty**: every city with at least 10,000 people in the region (about 12,000 worldwide and 900
in the contiguous US). Every target is built around a city from that pool, the ★ best answer
revealed after each round comes from it, and the city search only offers those cities. Obscure
towns are real answers, which keeps the skill ceiling high.
Directions, distances and the scoring formula are also the same at every difficulty. Everything is
in `src/lib/data/difficulty.ts`.

The **Daily Challenge** always starts from the region's **Medium** tier; Classic lets you choose.

**World starting cities**

- **Easy:** a curated list of about 70 world-famous cities (London, Paris, Tokyo, New York, Dubai, …).
- **Medium and Hard** use a recognisability score:
  `sitelinks + 30·log10(population / 100k)`, plus 10 for a national capital and 10 for a
  country's largest city.
  - A score of 190 or more is **Medium** (Porto, Calgary, Busan).
  - A score of 128–189 is **Hard** (Brno, Oulu, Windhoek). Hard cities also need a population of
    at least 75k unless they're a capital.
- A few curated pins override the score, boroughs such as Queens and Brooklyn are excluded, and
  starting cities must lie within ±67° latitude.

**USA starting cities** (contiguous US only), using `sitelinks + 30·log10(population / 100k)`:

- **Easy:** 22 curated cities (New York, Chicago, Miami, …).
- **Medium:** a score of 140 or more (Sacramento, Omaha, Pittsburgh).
- **Hard:** a score of 95–139 and at least 75k people (Topeka, Spokane, Fargo).

## USA mode

- The start city, every intended target and every guess stay in the **contiguous United States**
  (the lower 48 states plus DC).
  - Targets are checked against an outline of the US taken from the bundled Natural Earth
    1:110m boundaries (`src/lib/data/us-outline.ts`).
  - Guesses are restricted by state: the city search only offers US cities outside Alaska and
    Hawaii, and the engine rejects anything else.
- Legs are scaled to the country:

  | Round | Distance | Step | Directions |
  | --- | --- | --- | --- |
  | 1 | 200–600 km | 50 | 8 |
  | 2 | 300–800 km | 50 | 8 |
  | 3 | 400–1,200 km | 100 | 8 |
  | 4 | 600–1,600 km | 100 | 16 |
  | 5 | 800–2,400 km | 100 | 16 |

  Round 1 uses 8 directions because famous US cities are sparse: with only 4 directions, several
  Easy starts had no famous city along a clean compass line.
- The end-of-game map uses an Albers projection framed on the whole country.
- Denver is in the Easy tier but never starts a USA Easy game: no famous city lies along a usable
  compass line from it. It still appears as an answer.

## Daily Challenge and Classic

- **Daily:** `officialDailyChallenge(index, date, region)` is the region's Medium puzzle for that UTC
  date. It depends only on (date, region, generator version), so the browser and the server
  regenerate the identical puzzle. There is one attempt per region per day; a finished Daily is
  viewable but can't be replayed, and the other region is a separate attempt.
- **Classic:** a random seed (`newClassicSeed`) is stored with the game, which is regenerated from
  that seed. Starting a new Classic game replaces the region's previous one. Classic never affects
  the Daily streak, and has no puzzle number in the share text.
- **Streak:** consecutive UTC days with a finished Daily in either region (locally); the server
  also reports a per-region streak for signed-in players.
- Old links: `/practice` and `/play/*` redirect to `/` (Cloudflare Pages `_redirects`).

> **Limitations.** Puzzles are generated in the browser, so a determined player could compute the
> answers offline; what the server enforces is the one-attempt rule, valid cities and an
> authoritative score. A guest can play a Daily in two browsers and post the better attempt after
> signing in. Real anti-cheat would need server-side puzzle delivery.

## Geography

All calculations use a spherical Earth (mean radius 6,371.0088 km) and live in
`src/lib/geography`:

- `haversineDistance`: great-circle distance
- `initialBearing`: forward azimuth, in [0°, 360°)
- `destinationPoint`: the point reached from an origin given a bearing and distance, with
  longitude normalised across the date line and correct behaviour over the poles
- `angularDifference`: smallest angle between two bearings
- `normalizeLongitude`, `normalizeBearing`, `clampLatitude`
- `compassPointToBearing`, `bearingToCompassPoint` (4, 8 or 16 points)
- `CityIndex.nearest` / `kNearest`: cities stored as unit vectors, so the nearest one is the
  largest dot product. This is exact on the sphere and safe at the poles and the date line.

Directions are **initial great-circle bearings**: "6,000 km Northeast" means set off on a heading of
45° and follow the shortest path. How to Play explains this to players.

## Scoring

Each round scores against the **local target**: the point you would reach by following the
instruction from *your* current city. A mistake early on therefore doesn't keep costing you in
later rounds.

```ts
normalizedError = errorKm / max(targetDistanceKm, 300)
score = round(1000 · exp(-k · normalizedError²))   // clamped to 0–1000
// k = 1 in World, k = 2 in USA (SCORING.falloff)
```

World uses the gentler curve because its legs are long and its city grid is sparser. Only the
steepness differs by region; the normalisation, limits and rating thresholds are shared.

| Miss (as a share of the leg) | World (k = 1) | USA (k = 2) |
| --- | --- | --- |
| 10% | 990 | 980 |
| 25% | 939 | 882 |
| 50% | 779 | 607 |
| 67% (e.g. Chicago instead of Des Moines on a 750 km leg) | ≈640 | ≈410 |
| 100% | 368 | 135 |

The scoring function takes the region as a required argument, and the game engine passes the
challenge's region. The Edge Function replays guesses through that same engine, so the browser and
the server always score with the same formula. The generator still judges solvability with a
separate, frozen strict curve (`solvabilityScore`, k = 4), so tuning player scoring never changes
which puzzles are generated.

| Score | Rating | Share emoji | Glyph |
| --- | --- | --- | --- |
| 950–1,000 | Exceptional | 🟩 | ★ |
| 800–949 | Great | 🟩 | ● |
| 600–799 | Good | 🟨 | ◐ |
| 300–599 | Off course | 🟧 | ◌ |
| 0–299 | Lost | 🟥 | × |

The maximum is 5,000 points. **Final drift** is the distance between your last city and the end of
the intended route. It is tracked separately and doesn't affect the score. All constants are in
`src/lib/game/scoring.ts` (`SCORING`) so they can be tuned after playtesting.

## Daily challenge generation

`src/lib/game/challenge-generator.ts`

- **Seed:** `compass:v<GENERATOR_VERSION>:<YYYY-MM-DD>:<region>:<difficulty>:<variant>`, for
  example `compass:v2:2027-03-14:usa:hard:1`. It depends on nothing else: no storage, browser, time of day or
  previous games. It is fed to xmur3 and sfc32. Both use integer-only
  arithmetic, so every JavaScript engine produces the same random sequence.
- **Starting city:**
  - World: pick a continent using fixed weights (EU 26, AS 24, NA 18, SA 12, AF 12, OC 8), then a
    city on it from the difficulty's tier.
  - USA: pick uniformly from the USA tier.
  - Pools are sorted by city ID, so the order cities are loaded in can't change the result.
- **No `Math.random`:** a unit test replaces `Math.random` with a function that throws, then
  generates puzzles for every difficulty.
- **Fingerprint:** each challenge carries a fingerprint (generator version, start city and every
  instruction). Saved progress whose fingerprint doesn't match the regenerated puzzle is discarded
  rather than replayed against a different puzzle.
- **Round progression (World; see "USA mode" for USA):**

  | Round | Distance | Step | Directions |
  | --- | --- | --- | --- |
  | 1 | 300–800 km | 50 | 4 cardinal |
  | 2 | 500–1,500 km | 100 | 8 |
  | 3 | 1,000–2,500 km | 100 | 8 |
  | 4 | 1,500–4,000 km | 250 | 16 |
  | 5 | 2,500–6,000 km | 250 | 16 |

- **Validation:** each candidate instruction must pass all of these checks:
  - The intended target lies between 56°S and 71°N.
  - In USA mode, the intended target lies inside the contiguous US.
  - A city from the mode's **answer pool** near the intended target scores at least 900.
  - Five simulated players (choosing within the answer pool), who pick the 1st, 2nd, 3rd, 5th and 8th-closest city every round,
    each still have a city scoring at least 550 from wherever they are, with an average of at
    least 800. This keeps bad guesses from leaving players stranded.
  - The instruction doesn't almost exactly reverse the previous leg.
- **Fallback:** if 24 seeded attempts all fail, every direction and distance for that round is
  searched in a seeded order and the best one meeting relaxed thresholds is used. If a whole
  route still fails, the next seeded starting city is tried. Every step depends only on the seed,
  never on any player's guesses.
- **Cross-engine safety:** threshold checks use distances rounded to whole kilometres, so 1-ulp
  differences in `Math.sin` between browsers can't flip a decision.

Generating a puzzle takes 1–5 ms. For each of the six modes, a unit test sweeps 365 consecutive
days and checks that:

- every intended target is in bounds and has a city from the answer pool nearby;
- a player who always picks the best pool city averages over 4,500, and fewer than 2% of days
  fall below 4,000;
- a player who always picks the 4th-best pool city is stranded (best available score under 300)
  in fewer than 2% of rounds;
  - USA Easy, with only about 60 famous cities, is allowed 4%. Real players may pick any US city,
    so the measure is stricter than actual play.
- starting cities come from the mode's tier and are spread across it.

> Changing the generator **or** the city dataset changes future puzzles. Bump
> `GENERATOR_VERSION` and the dataset file name together, and roll changes out from a new epoch
> date.

## Persistence

All data is stored under one LocalStorage key, `compass:data`, with `schemaVersion: 4`. It holds:

- settings (units and theme),
- games keyed by `<UTC date>#daily:<region>` (last 14 days) and `classic#<region>`,
- statistics (one history, filterable by mode, region and difficulty).

Each game stores its challenge ID, type, seed, UTC date, region, difficulty, variant, puzzle
fingerprint, status, guesses, current round, round scores, current city, final score and
timestamps. The guesses are the source of truth: on load, everything else is recomputed from them
and the regenerated puzzle.

**Migration:**

- v1 (before difficulties) keeps settings and daily statistics. Old single-puzzle games and
  practice data are dropped.
- v2 and v3 keep settings and statistics (old records count as World, Daily games). Their saved
  games are dropped, because the generator and game model changed.
- Data from an unknown future schema resets to defaults.

**Generation is separate from progress.** A Daily comes only from (date, region), a Classic game only from its stored seed, and
stored state never feeds back into it. Clearing storage gives you a fresh attempt at the
**identical** puzzle.

Recovery from bad data:

- Corrupted JSON is backed up to `compass:data:corrupt-backup` and the app starts fresh.
- Malformed fields fall back to defaults.
- Restored games are checked against their challenge (`reconcileGameState`): unknown or duplicate
  cities, or another day's state, are discarded.

Streaks count consecutive **UTC** days with at least one completed journey. Finishing several
games on one day counts as one streak day.

**Cross-tab safety:** every write is a read-modify-write against the latest LocalStorage value, so
two tabs can't overwrite each other's progress. Open tabs re-sync through the `storage` event. A
game can't be started twice, and a round can't be submitted twice, because the engine rejects
both transitions.

## Accessibility and performance

- The city search follows the ARIA combobox pattern: arrow keys, Home/End, Enter to choose,
  Enter again to travel, Esc to close or clear.
- Modals use the native `<dialog>` element, which traps focus.
- Focus indicators are visible, and the compass and map have text labels for screen readers.
- Round results move focus to their heading and are announced through live regions.
- Performance is never shown by colour alone: there's a glyph and a score as well.
- Animations respect `prefers-reduced-motion`.
- Map route colours were checked with a colour-vision-deficiency validator. Because they sit in
  the 6–8 ΔE band, they're always paired with dashed vs solid lines, different marker shapes and
  a legend.
- Dark mode has its own palette, and the theme is applied before first paint.
- The city data loads once (about 355 KB gzipped). The world map and its boundaries load only
  when the summary screen opens.
- Search runs in memory (a few ms per keystroke) and uses `useDeferredValue`.
- Pages are prerendered static shells; anything that depends on the date or storage renders
  after mount, so there are no hydration mismatches.

## Backend and deployment

| Piece | Role |
| --- | --- |
| Cloudflare Pages | Static site (`out/`), CDN, datasets, flags |
| Supabase Auth | Google sign-in and sessions |
| Supabase Postgres | `profiles`, `daily_results` (leaderboards, streaks) |
| Supabase Edge Function `submit-daily` | Authoritative scoring |

**How a Daily score is posted.** After a signed-in player finishes, the browser sends
`{ date, region, guesses, fingerprint }` to `submit-daily`. The function verifies the session JWT,
regenerates the day's puzzle, replays the guesses through the same engine, scores them itself and
records the result through `submit_daily_result()`. The first valid submission per player, region
and day wins, so totals can't be faked or retried. Guesses are never readable by clients.

**Security model** (`supabase/migrations/…_daily_leaderboards.sql`): leaderboards and profiles are
publicly readable (guesses excluded by column grants); clients can only change their own display
name; all result writes go through the service-role-only function. Every new account gets a unique generated name (`Navigator-…`) and is asked once, after first sign-in, to choose their own. `profiles.name_chosen` records that; a database trigger sets it, so clients can't fake it. Names are 3–20 characters and unique ignoring case, enforced by a check constraint and a unique index. The leaderboard query is a
single read served by the index on `(date, region, total desc, completed_at)`.

### Deploy steps

1. **Supabase:** create a project, then `supabase link --project-ref <ref>` and
   `supabase db push`.
2. **Google sign-in:** create a Google Cloud OAuth client (type: web) with redirect URI
   `https://<ref>.supabase.co/auth/v1/callback`. In Supabase → Authentication → Providers, enable
   Google with that client ID and secret. Under URL Configuration set the Site URL to your Pages
   domain and add preview/localhost URLs to the redirect allow-list.
3. **Edge Function:** `npm run edge:build` (same commit and `NEXT_PUBLIC_PUZZLE_EPOCH` as the
   frontend), then `supabase functions deploy submit-daily` and
   `supabase secrets set ALLOWED_ORIGINS=https://your-site.pages.dev`
   (comma-separated for several origins). `SUPABASE_URL` and the service-role key are provided
   automatically.
4. **Cloudflare Pages:** connect the repository, build command `npm run build`, output directory
   `out`, Node 20+. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `NEXT_PUBLIC_SITE_URL` (and the epoch if you changed it).
5. **Smoke test:** sign in, play the USA Daily, check your row on `/leaderboard/usa`, and confirm a
   second submission returns the stored result.

Redeploy the Edge Function whenever game logic or the dataset changes, so server scoring matches
the deployed frontend (a mismatch is rejected as a stale puzzle).

## Deviations from the original brief

- **Map library:** d3-geo with TopoJSON instead of MapLibre GL. It's much smaller, needs no tile
  server or style JSON, and draws great-circle routes natively.
- **Major cities** are defined by Wikimedia sitelinks rather than population. See
  "What counts as a major city".
- **Puzzle numbers before the epoch:** dates before 2027-01-01 are playable previews rather than
  zero or negative numbers.
- **Not-started state:** each puzzle opens on a "Begin journey" screen that hides the starting
  city. Only starting a journey uses up that day's attempt.
- **Modes:** the original three-games-a-day limit was replaced by a Daily Challenge plus unlimited Classic (see "Daily Challenge and Classic").
- **USA mode** is an addition beyond the original brief (see "USA mode").
- **Flag emoji:** Windows doesn't render regional-indicator flags, so it shows two-letter codes
  instead. The country name is always shown next to the flag.
