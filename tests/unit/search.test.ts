import { describe, expect, it } from "vitest";
import { CitySearch } from "@/lib/search/city-search";
import { foldText } from "@/lib/search/normalize";
import { countryFlag } from "@/lib/data/flags";
import { loadTestData } from "./helpers";

const { cities } = loadTestData();
const search = new CitySearch(cities);
const top = (q: string) => search.search(q)[0]?.city;

describe("foldText", () => {
  it("removes accents, case and punctuation", () => {
    expect(foldText("São Paulo")).toBe("sao paulo");
    expect(foldText("KÖLN")).toBe("koln");
    expect(foldText("St. John's")).toBe("st johns");
    expect(foldText("Øslo–Łódź")).toBe("oslo lodz");
    expect(foldText("Straße")).toBe("strasse");
  });
});

describe("CitySearch", () => {
  it("finds cities case- and accent-insensitively", () => {
    expect(top("PARIS")?.countryCode).toBe("FR");
    expect(top("sao paulo")?.name).toBe("São Paulo");
    expect(top("reykjavik")?.name).toBe("Reykjavík");
    expect(top("zurich")?.countryCode).toBe("CH");
  });
  it("matches prefixes", () => {
    expect(search.search("toky").map((r) => r.city.name)).toContain("Tokyo");
  });
  it("matches alternate names and reports the alias", () => {
    const kiev = search.search("kiev")[0]!;
    expect(kiev.city.name).toBe("Kyiv");
    expect(kiev.matchedAlias).toBe("Kiev");
    expect(top("bombay")?.name).toBe("Mumbai");
    expect(top("munchen")?.name).toBe("Munich");
    expect(top("saigon")?.name).toBe("Ho Chi Minh City");
  });
  it("ranks more populous same-named cities first and disambiguates with a qualifier", () => {
    expect(top("london")?.countryCode).toBe("GB");
    expect(top("london, canada")?.countryCode).toBe("CA");
    expect(top("portland maine")?.admin1).toBe("Maine");
    expect(top("paris tx")?.countryCode).not.toBe("FR");
    expect(top("san jose, costa rica")?.countryCode).toBe("CR");
    expect(top("cambridge, usa")?.countryCode).toBe("US");
  });
  it("limits results and ignores empty queries", () => {
    expect(search.search("san", 5)).toHaveLength(5);
    expect(search.search("   ")).toEqual([]);
    expect(search.search(",")).toEqual([]);
  });
  it("is fast enough for keystroke search", () => {
    const t = performance.now();
    for (const q of ["a", "be", "ber", "berl", "berli", "berlin"]) search.search(q);
    expect((performance.now() - t) / 6).toBeLessThan(50);
  });
});

describe("countryFlag", () => {
  it("builds regional-indicator flags", () => {
    expect(countryFlag("FR")).toBe("🇫🇷");
    expect(countryFlag("jp")).toBe("🇯🇵");
    expect(countryFlag("???")).toBe("🏳️");
  });
});
