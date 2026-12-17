import { describe, expect, it } from "vitest";
import {
  CityIndex,
  angularDifference,
  bearingToCompassPoint,
  compassPointToBearing,
  compassPointsFor,
  destinationPoint,
  greatCirclePoints,
  haversineDistance,
  initialBearing,
  kmToMiles,
  normalizeBearing,
  normalizeLongitude,
} from "@/lib/geography";
import type { City } from "@/types";

const PARIS = { lat: 48.8566, lon: 2.3522 };
const LONDON = { lat: 51.5074, lon: -0.1278 };
const NYC = { lat: 40.7128, lon: -74.006 };
const SYDNEY = { lat: -33.8688, lon: 151.2093 };

describe("haversineDistance", () => {
  it("matches known city-pair distances", () => {
    expect(haversineDistance(PARIS, LONDON)).toBeCloseTo(343.5, 0);
    expect(haversineDistance(LONDON, NYC)).toBeCloseTo(5570, -1);
    expect(haversineDistance(NYC, SYDNEY)).toBeCloseTo(15990, -2);
  });
  it("is zero for identical points and symmetric", () => {
    expect(haversineDistance(PARIS, PARIS)).toBe(0);
    expect(haversineDistance(PARIS, NYC)).toBeCloseTo(haversineDistance(NYC, PARIS), 9);
  });
  it("handles antipodal points", () => {
    expect(haversineDistance({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(Math.PI * 6371.0088, 3);
  });
  it("is short across the international date line", () => {
    // Fiji (178°E) to Samoa (-172°W) is ~1,100 km, not ~19,000 km.
    expect(haversineDistance({ lat: -18.1, lon: 178.4 }, { lat: -13.8, lon: -171.8 })).toBeLessThan(1200);
  });
  it("handles polar coordinates", () => {
    expect(haversineDistance({ lat: 90, lon: 0 }, { lat: 90, lon: 123 })).toBeCloseTo(0, 6);
    expect(haversineDistance({ lat: 90, lon: 0 }, { lat: -90, lon: 0 })).toBeCloseTo(Math.PI * 6371.0088, 3);
  });
  it("converts to miles", () => {
    expect(kmToMiles(1.609344)).toBeCloseTo(1, 9);
  });
});

describe("initialBearing", () => {
  it("returns cardinal bearings on the equator and meridians", () => {
    expect(initialBearing({ lat: 0, lon: 0 }, { lat: 10, lon: 0 })).toBeCloseTo(0, 6);
    expect(initialBearing({ lat: 0, lon: 0 }, { lat: 0, lon: 10 })).toBeCloseTo(90, 6);
    expect(initialBearing({ lat: 0, lon: 0 }, { lat: -10, lon: 0 })).toBeCloseTo(180, 6);
    expect(initialBearing({ lat: 0, lon: 0 }, { lat: 0, lon: -10 })).toBeCloseTo(270, 6);
  });
  it("matches a known bearing (Paris → London ≈ 330°)", () => {
    expect(initialBearing(PARIS, LONDON)).toBeCloseTo(330, -1);
  });
  it("points east across the date line", () => {
    expect(initialBearing({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeCloseTo(90, 6);
  });
  it("is always within [0, 360)", () => {
    const b = initialBearing(NYC, SYDNEY);
    expect(b).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThan(360);
  });
});

describe("destinationPoint", () => {
  it("round-trips with distance and bearing", () => {
    for (const bearing of [0, 37, 90, 145, 180, 233, 270, 315]) {
      for (const d of [300, 1500, 6000]) {
        const dest = destinationPoint(PARIS, bearing, d);
        expect(haversineDistance(PARIS, dest)).toBeCloseTo(d, 6);
        expect(angularDifference(initialBearing(PARIS, dest), bearing)).toBeLessThan(1e-6);
      }
    }
  });
  it("normalises longitude across the international date line", () => {
    const dest = destinationPoint({ lat: 0, lon: 179 }, 90, 500);
    expect(dest.lon).toBeLessThan(-175);
    expect(dest.lon).toBeGreaterThanOrEqual(-180);
  });
  it("travels over the pole correctly", () => {
    // 1,000 km north from 85°N lands on the other side of the pole.
    const dest = destinationPoint({ lat: 85, lon: 0 }, 0, 1000);
    expect(dest.lat).toBeGreaterThan(80);
    expect(Math.abs(dest.lon)).toBeCloseTo(180, 0);
  });
  it("is exact at the equator for 1° of arc", () => {
    const dest = destinationPoint({ lat: 0, lon: 0 }, 90, (Math.PI / 180) * 6371.0088);
    expect(dest.lat).toBeCloseTo(0, 9);
    expect(dest.lon).toBeCloseTo(1, 9);
  });
});

describe("greatCirclePoints", () => {
  it("starts and ends at the endpoints and stays on the arc", () => {
    const pts = greatCirclePoints(LONDON, NYC, 10);
    expect(pts).toHaveLength(11);
    expect(haversineDistance(pts[0]!, LONDON)).toBeLessThan(0.001);
    expect(haversineDistance(pts[10]!, NYC)).toBeLessThan(0.001);
    const total = pts.slice(1).reduce((s, p, i) => s + haversineDistance(pts[i]!, p), 0);
    expect(total).toBeCloseTo(haversineDistance(LONDON, NYC), 0);
  });
});

describe("normalisation and angles", () => {
  it("normalises bearings", () => {
    expect(normalizeBearing(360)).toBe(0);
    expect(normalizeBearing(-90)).toBe(270);
    expect(normalizeBearing(725)).toBe(5);
  });
  it("normalises longitudes", () => {
    expect(normalizeLongitude(180)).toBe(-180);
    expect(normalizeLongitude(190)).toBe(-170);
    expect(normalizeLongitude(-190)).toBe(170);
    expect(normalizeLongitude(540)).toBe(-180);
    expect(normalizeLongitude(45)).toBe(45);
  });
  it("computes the smallest angular difference", () => {
    expect(angularDifference(350, 10)).toBe(20);
    expect(angularDifference(10, 350)).toBe(20);
    expect(angularDifference(0, 180)).toBe(180);
    expect(angularDifference(90, 90)).toBe(0);
    expect(angularDifference(-30, 30)).toBe(60);
  });
});

describe("compass points", () => {
  it("converts compass points to bearings", () => {
    expect(compassPointToBearing("N")).toBe(0);
    expect(compassPointToBearing("NE")).toBe(45);
    expect(compassPointToBearing("SSW")).toBe(202.5);
    expect(compassPointToBearing("NNW")).toBe(337.5);
  });
  it("lists points per precision", () => {
    expect(compassPointsFor(4)).toEqual(["N", "E", "S", "W"]);
    expect(compassPointsFor(8)).toEqual(["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
    expect(compassPointsFor(16)).toHaveLength(16);
  });
  it("converts bearings to the nearest compass point", () => {
    expect(bearingToCompassPoint(359, 4)).toBe("N");
    expect(bearingToCompassPoint(44, 8)).toBe("NE");
    expect(bearingToCompassPoint(100, 16)).toBe("E");
    expect(bearingToCompassPoint(-22.5, 16)).toBe("NNW");
  });
});

describe("CityIndex", () => {
  const mk = (id: number, lat: number, lon: number): City => ({
    id, name: `C${id}`, alternateNames: [], countryCode: "XX", countryName: "X", continent: "EU",
    admin1: null, lat, lon, population: 1, isCapital: false, prominence: 0, sitelinks: 0, isMajor: false,
  });
  const cities = [mk(1, 0, 179.5), mk(2, 0, -179.8), mk(3, 10, 0), mk(4, 89.9, 0), mk(5, 89.9, 180)];
  const index = new CityIndex(cities);

  it("finds the nearest city across the date line", () => {
    expect(index.nearest({ lat: 0, lon: -179.9 })?.city.id).toBe(2);
    expect(index.nearest({ lat: 0, lon: 179.9 })?.city.id).toBe(2);
  });
  it("respects exclusions", () => {
    expect(index.nearest({ lat: 0, lon: -179.9 }, new Set([2]))?.city.id).toBe(1);
  });
  it("returns accurate distances and ordering", () => {
    const res = index.kNearest({ lat: 0, lon: 180 }, 3);
    expect(res.map((r) => r.city.id)).toEqual([2, 1, 5]); // (89.9, 180) is ~10,000 km away; (10, 0) is ~18,900 km
    expect(res[0]!.distanceKm).toBeCloseTo(haversineDistance({ lat: 0, lon: 180 }, cities[1]!), 3);
  });
  it("handles polar neighbours", () => {
    const res = index.kNearest({ lat: 90, lon: 0 }, 2);
    expect(res.map((r) => r.city.id).sort()).toEqual([4, 5]);
  });
});
