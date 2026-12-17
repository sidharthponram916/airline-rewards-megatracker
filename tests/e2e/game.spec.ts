import { expect, test, type Page } from "@playwright/test";

const WORLD_CANDIDATES = ["Berlin", "Cairo", "Lima", "Tokyo", "Perth", "Oslo", "Dakar", "Denver", "Manila"];
const US_CANDIDATES = ["Denver", "Chicago", "Dallas", "Boston", "Omaha", "Memphis", "Seattle", "Atlanta", "Phoenix"];

type Region = "World" | "USA";
type Level = "Easy" | "Medium" | "Hard";

async function dismissHelp(page: Page) {
  const dialog = page.locator("dialog[open]");
  if (await dialog.count()) await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

async function openHub(page: Page) {
  await page.goto("/");
  await dismissHelp(page);
}

/** Selects a radio option on the hub by its (case-sensitive) name. */
async function pick(page: Page, name: Region | Level) {
  await page.getByRole("radio", { name: new RegExp(`\\b${name}\\b`) }).check({ force: true });
}

/** Starts (or resumes) today's Daily for a region from the hub. */
async function startDaily(page: Page, region: Region) {
  await openHub(page);
  await pick(page, region);
  await page.getByRole("button", { name: `Play today’s ${region} Daily` }).click();
  await expect(page).toHaveURL(new RegExp(`/daily/${region.toLowerCase()}/$`));
  await expect(page.getByRole("combobox")).toBeVisible();
}

/** Starts a new Classic game for a region and difficulty from the hub. */
async function startClassic(page: Page, region: Region, level: Level) {
  await openHub(page);
  await pick(page, region);
  await pick(page, level);
  await page.getByRole("button", { name: `Start Classic · ${level}` }).click();
  await expect(page).toHaveURL(new RegExp(`/classic/${region.toLowerCase()}/$`));
  await expect(page.getByRole("combobox")).toBeVisible();
}

/** Selects the first available (unvisited) city from a list of candidates, using the keyboard. */
async function chooseCity(page: Page, candidates: string[]) {
  const input = page.getByRole("combobox");
  for (const q of candidates) {
    await input.fill(q);
    const option = page.locator('[role=option][aria-disabled="false"]').first();
    if (await option.count()) {
      await input.press("ArrowDown");
      await input.press("ArrowUp");
      await page.locator('[role=option][aria-selected="true"]').waitFor();
      await input.press("Enter");
      await expect(page.getByRole("button", { name: /Travel/ })).toBeEnabled();
      return;
    }
  }
  throw new Error("No available city found");
}

async function playRound(page: Page, round: number, candidates = WORLD_CANDIDATES) {
  await expect(page.getByRole("listitem", { name: `Round ${round}: current round` })).toBeVisible();
  await chooseCity(page, candidates);
  await page.getByRole("button", { name: /Travel/ }).click();
  await expect(page.getByText(`Round ${round} · You travelled to`)).toBeVisible();
}

async function continueJourney(page: Page, final: boolean) {
  await page.getByRole("button", { name: final ? "See your journey" : "Continue Journey" }).click();
}

async function finishGame(page: Page, candidates = WORLD_CANDIDATES) {
  for (let r = 1; r <= 5; r++) {
    await playRound(page, r, candidates);
    await continueJourney(page, r === 5);
  }
  await expect(page.getByText("Journey complete")).toBeVisible();
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("compass:data") ?? "{}"));
const startHeading = async (page: Page) => (await page.getByRole("heading", { level: 2 }).first().innerText()).trim();
/** The current round's instruction, e.g. "700 km South". */
const instruction = (page: Page) => page.locator('p[aria-live="polite"]').filter({ hasText: /\d/ }).first().innerText();
/** Identifies a puzzle by its starting city and first instruction. */
const puzzleOf = async (page: Page) => `${await startHeading(page)} | ${await instruction(page)}`;

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
});

test("first-visit help appears once, not on every page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("button", { name: "Play today’s World Daily" })).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("the hub offers Daily and Classic per region, with Competitive and Party coming soon", async ({ page }) => {
  await openHub(page);
  await expect(page.getByRole("heading", { name: "Daily Challenge · World" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Classic · World" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose a difficulty" })).toBeDisabled();
  await expect(page.getByText("Competitive")).toBeVisible();
  await expect(page.getByText("Party")).toBeVisible();
  await expect(page.getByText("Coming soon")).toHaveCount(2);
  await pick(page, "USA");
  await expect(page.getByRole("heading", { name: "Daily Challenge · USA" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Classic · USA" })).toBeVisible();
  await expect(page.getByText("e.g. Topeka, Spokane, Fargo")).toBeVisible();
  await pick(page, "Medium");
  await expect(page.getByRole("button", { name: "Start Classic · Medium" })).toBeEnabled();
  // Choosing doesn't start anything.
  await page.reload();
  expect(Object.keys((await stored(page)).games ?? {})).toHaveLength(0);
});

test("plays a full Daily, persists completion and offers the leaderboard", async ({ page }) => {
  await startDaily(page, "World");
  for (let r = 1; r <= 5; r++) {
    await playRound(page, r);
    await expect(page.getByRole("button", { name: /Travel/ })).toHaveCount(0); // no duplicate submissions
    await continueJourney(page, r === 5);
  }
  await expect(page.getByText("Journey complete")).toBeVisible();
  await expect(page.getByRole("img", { name: /Map of your journey/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Daily leaderboard" })).toHaveAttribute("href", "/leaderboard/world/");

  await page.getByRole("region", { name: "Round by round" }).getByRole("button", { name: /Round 3/ }).click();
  await expect(page.getByText("Round 3:", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText("Journey complete")).toBeVisible();

  const data = await stored(page);
  const key = Object.keys(data.games).find((k) => k.endsWith("#daily:world"))!;
  expect(key).toBeTruthy();
  expect(data.schemaVersion).toBe(4);
  expect(data.games[key]).toMatchObject({ type: "daily", region: "world", difficulty: "medium", status: "completed" });
  expect(data.games[key].finalScore).toBe(data.games[key].roundScores.reduce((a: number, b: number) => a + b, 0));
  expect(data.stats.gamesCompleted).toBe(1);
  expect(data.stats.currentStreak).toBe(1);
});

test("the Daily is a single attempt per region; the other region is separate", async ({ page, isMobile }) => {
  test.skip(isMobile, "Long flow; covered on desktop.");
  test.setTimeout(120_000);
  await startDaily(page, "World");
  await finishGame(page);
  await openHub(page);
  await expect(page.getByRole("button", { name: /Play today’s World Daily/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "View" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Leaderboard" })).toHaveAttribute("href", "/leaderboard/world/");
  await pick(page, "USA");
  await expect(page.getByRole("button", { name: "Play today’s USA Daily" })).toBeVisible();
});

test("Classic is unlimited, random each time, and tracks personal bests", async ({ page, isMobile }) => {
  test.skip(isMobile, "Long flow; covered on desktop.");
  test.setTimeout(120_000);
  await startClassic(page, "World", "Easy");
  const first = await puzzleOf(page);
  await finishGame(page);
  const data = await stored(page);
  expect(data.games["classic#world"]).toMatchObject({ type: "classic", difficulty: "easy", status: "completed" });
  expect(data.stats.currentStreak).toBe(0); // Classic never affects the Daily streak

  await page.getByRole("button", { name: /^Play again · World · Classic · Easy/ }).click();
  await expect(page.getByRole("combobox")).toBeVisible();
  expect(await puzzleOf(page)).not.toBe(first);

  await openHub(page);
  await expect(page.locator("label").filter({ hasText: "Easy" }).filter({ hasText: "Best" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Resume Easy · Round 1 of 5/ })).toBeVisible();
});

test("USA mode shows states and stays inside the contiguous US", async ({ page, isMobile }) => {
  test.skip(isMobile, "Long flow; covered on desktop.");
  await startClassic(page, "USA", "Easy");
  const location = page.getByRole("heading", { level: 2 }).first();
  await expect(location).not.toContainText("United States");
  await expect(location.getByRole("img", { name: /^Flag of / })).toHaveAttribute("src", /\/flags\/us\/[a-z]{2}\.png$/);
  await expect(page.getByRole("combobox")).toHaveAttribute("placeholder", "Search for a US city…");
  await page.getByRole("combobox").fill("Toronto");
  await expect(page.locator("[role=option]")).toHaveCount(0);
  await page.getByRole("combobox").fill("Honolulu");
  await expect(page.locator("[role=option]")).toHaveCount(0);
  await finishGame(page, US_CANDIDATES);
  const roundCities = page.getByRole("button", { name: /Round \d/ });
  expect((await roundCities.allInnerTexts()).join(" ")).not.toContain("🇺🇸");
  await expect(roundCities.first().locator('img[src^="/flags/us/"]')).toHaveCount(1);
});

test("refreshing resumes an in-progress game", async ({ page }) => {
  await startDaily(page, "World");
  await playRound(page, 1);
  const destination = await page.locator("#round-result-heading").innerText();
  await page.reload();
  await expect(page.locator("#round-result-heading")).toHaveText(destination);
  await continueJourney(page, false);
  await playRound(page, 2);
  await page.reload();
  await expect(page.getByText("Round 2 · You travelled to")).toBeVisible();
  await expect(page.getByRole("listitem", { name: /Round 1: \d+ points/ })).toBeVisible();

  await openHub(page);
  await expect(page.getByRole("link", { name: /^Resume today’s World Daily, round 2 of 5/ })).toBeVisible();
  expect((await stored(page)).stats.gamesPlayed).toBe(1);
});

test("the Daily puzzle is identical after clearing storage", async ({ page }) => {
  await startDaily(page, "World");
  const puzzle = await puzzleOf(page);
  expect(puzzle).toMatch(/\| \d[\d,]* (km|mi) \w+/);
  await page.evaluate(() => localStorage.clear());
  await startDaily(page, "World");
  expect(await puzzleOf(page)).toBe(puzzle);
});

test("an unstarted Daily page offers to start it; an unstarted Classic page points to the hub", async ({ page }) => {
  await page.goto("/daily/usa/");
  await dismissHelp(page);
  await expect(page.getByText("Today’s USA Daily Challenge")).toBeVisible();
  await page.getByRole("button", { name: "Start the Daily" }).click();
  await expect(page.getByRole("combobox")).toBeVisible();
  expect(Object.keys((await stored(page)).games).some((k) => k.endsWith("#daily:usa"))).toBe(true);

  await page.goto("/classic/world/");
  await expect(page.getByText("No World Classic game in progress.")).toBeVisible();
  await page.getByRole("link", { name: /Choose a game/ }).click();
  await expect(page.getByRole("heading", { name: "Daily Challenge · World" })).toBeVisible();
});

test("a Daily started in another tab is picked up", async ({ page, context }) => {
  await openHub(page);
  const other = await context.newPage();
  await other.goto("/");
  await dismissHelp(other);
  await expect(other.getByRole("button", { name: "Play today’s World Daily" })).toBeVisible();
  await startDaily(page, "World");
  await expect(other.getByRole("link", { name: /^Resume today’s World Daily/ })).toBeVisible();
});

test("progress in one tab updates a second tab on the same game", async ({ page, context }) => {
  await startDaily(page, "World");
  const other = await context.newPage();
  await other.goto("/daily/world/");
  await expect(other.getByRole("combobox")).toBeVisible();
  await playRound(page, 1);
  await expect(other.getByText("Round 1 · You travelled to")).toBeVisible();
});

test("marks visited cities as unavailable", async ({ page }) => {
  await startDaily(page, "World");
  const start = (await startHeading(page)).split(",")[0]!.trim();
  await page.getByRole("combobox").fill(start);
  await expect(page.locator('[role=option][aria-disabled="true"]').first()).toContainText("Visited");
});

test("recovers from corrupted storage", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("compass:data", "{broken"));
  await page.reload();
  await dismissHelp(page);
  await expect(page.getByRole("button", { name: "Play today’s World Daily" })).toBeVisible();
});

test("old slot routes are gone", async ({ page }) => {
  // /practice and /play/* redirect to the hub on Cloudflare Pages (public/_redirects); the local
  // static server has no redirect rules, so here they are simply not found.
  expect((await page.goto("/play/1/"))?.status()).toBe(404);
  expect((await page.goto("/daily/mars/"))?.status()).toBe(404);
});

test("guest-only builds show no sign-in or leaderboard entry points", async ({ page }) => {
  await openHub(page);
  await expect(page.getByRole("link", { name: "Leaderboards" })).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toHaveCount(0);
  await page.goto("/leaderboard/usa/");
  await expect(page.getByText("Leaderboards aren’t available in this build.")).toBeVisible();
});

test("share text is spoiler-free and names the mode", async ({ page, isMobile }) => {
  test.skip(isMobile);
  await startDaily(page, "World");
  const cities: string[] = [];
  for (let r = 1; r <= 5; r++) {
    await playRound(page, r);
    cities.push((await page.locator("#round-result-heading").innerText()).split(",")[0]!.trim());
    await continueJourney(page, r === 5);
  }
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    (window as unknown as { __copied: string }).__copied = "";
    navigator.clipboard.writeText = async (t: string) => {
      (window as unknown as { __copied: string }).__copied = t;
    };
  });
  await page.getByRole("button", { name: "Share results" }).click();
  await expect(page.getByText("Copied to clipboard")).toBeVisible();
  const text = await page.evaluate(() => (window as unknown as { __copied: string }).__copied);
  expect(text).toMatch(/🧭 Compass .* · World · Daily/);
  expect(text).toMatch(/\/ 5,000/);
  expect(text).toMatch(/[🟩🟨🟧🟥]{5}/u);
  for (const c of cities) expect(text).not.toContain(c);
});

test("keyboard-only play works through the first round", async ({ page }) => {
  await openHub(page);
  await page.getByRole("button", { name: "Play today’s World Daily" }).focus();
  await page.keyboard.press("Enter");
  const input = page.getByRole("combobox");
  await expect(input).toBeVisible();
  await input.focus();
  await page.keyboard.type("Madrid");
  await page.keyboard.press("Enter"); // choose highlighted option
  await page.keyboard.press("Enter"); // travel
  await expect(page.getByText("Round 1 · You travelled to")).toBeVisible();
  await expect(page.locator("#round-result-heading")).toBeFocused();
});
