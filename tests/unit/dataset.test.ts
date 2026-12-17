import { describe, expect, it } from "vitest";
import { loadTestData } from "./helpers";

const { cities } = loadTestData();

describe("city dataset", () => {
  it("contains a substantial set of cities with unique IDs", () => {
    expect(cities.length).toBeGreaterThan(10_000);
    expect(new Set(cities.map((c) => c.id)).size).toBe(cities.length);
  });
  it("has valid coordinates and required fields", () => {
    for (const c of cities) {
      expect(c.lat).toBeGreaterThanOrEqual(-90);
      expect(c.lat).toBeLessThanOrEqual(90);
      expect(c.lon).toBeGreaterThanOrEqual(-180);
      expect(c.lon).toBeLessThanOrEqual(180);
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.countryCode).toMatch(/^[A-Z]{2}$/);
      expect(c.countryName.length).toBeGreaterThan(0);
    }
  });
  it("covers every inhabited continent", () => {
    const counts = new Map<string, number>();
    for (const c of cities) counts.set(c.continent, (counts.get(c.continent) ?? 0) + 1);
    for (const k of ["AF", "AS", "EU", "NA", "SA", "OC"]) expect(counts.get(k) ?? 0).toBeGreaterThan(100);
  });
  it("includes national capitals regardless of size", () => {
    for (const name of ["Vaduz", "Funafuti", "Nuuk", "Reykjavík", "Canberra"]) {
      expect(cities.some((c) => c.name === name && c.isCapital), name).toBe(true);
    }
  });
  it("defines roughly 1,000 major cities by Wikipedia sitelinks", () => {
    const major = cities.filter((c) => c.isMajor);
    expect(major.length).toBeGreaterThan(800);
    expect(major.length).toBeLessThan(1300);
    const byName = (n: string, cc: string) => cities.find((c) => c.name === n && c.countryCode === cc)!;
    for (const [n, cc] of [["Paris", "FR"], ["Mexico City", "MX"], ["Split", "HR"], ["Trondheim", "NO"], ["Cancún", "MX"]] as const) {
      expect(byName(n, cc).isMajor, n).toBe(true);
    }
    for (const [n, cc] of [["Murfreesboro", "US"], ["Sortland", "NO"], ["New Cairo", "EG"], ["Weifang", "CN"]] as const) {
      expect(byName(n, cc).isMajor, n).toBe(false);
    }
  });
  it("includes well-known cities at plausible coordinates", () => {
    const paris = cities.find((c) => c.name === "Paris" && c.countryCode === "FR")!;
    expect(paris.lat).toBeCloseTo(48.85, 1);
    expect(paris.lon).toBeCloseTo(2.35, 1);
  });
});
