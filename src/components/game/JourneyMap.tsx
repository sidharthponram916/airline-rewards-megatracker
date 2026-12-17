"use client";

import { useEffect, useMemo, useState } from "react";
import { geoAlbers, geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { FeatureCollection, MultiLineString } from "geojson";
import type { Coordinates, DistanceUnit, JourneySummary, Region, RoundResult } from "@/types";
import { CONTIGUOUS_US_OUTLINE } from "@/lib/data/us-outline";
import { WORLD_URL } from "@/lib/data/dataset";
import { formatDistance } from "@/lib/format";

interface JourneyMapProps {
  region: Region;
  summary: JourneySummary;
  results: RoundResult[];
  selectedRound: number | null;
  onSelectRound: (round: number | null) => void;
  unit: DistanceUnit;
}

interface World {
  land: FeatureCollection;
  borders: MultiLineString;
}

let worldPromise: Promise<World> | null = null;
function loadWorld(): Promise<World> {
  worldPromise ??= fetch(WORLD_URL)
    .then((r) => {
      if (!r.ok) throw new Error("Map data unavailable");
      return r.json() as Promise<Topology<{ countries: GeometryCollection }>>;
    })
    .then((topo) => ({
      land: feature(topo, topo.objects.countries) as unknown as FeatureCollection,
      borders: mesh(topo, topo.objects.countries, (a, b) => a !== b) as MultiLineString,
    }))
    .catch((e: unknown) => {
      worldPromise = null;
      throw e;
    });
  return worldPromise;
}

const MAP_STAR = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 === 0 ? 10 : 4.2;
  const a = (i * Math.PI) / 5;
  return `${i === 0 ? "M" : "L"}${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
}).join(" ") + " Z";

const W = 960;
const H = 540;
const lonLat = (c: Coordinates): [number, number] => [c.lon, c.lat];

/** Circular mean longitude, so routes crossing the date line centre correctly. */
function centerLongitude(points: Coordinates[]): number {
  let x = 0, y = 0;
  for (const p of points) {
    x += Math.cos((p.lon * Math.PI) / 180);
    y += Math.sin((p.lon * Math.PI) / 180);
  }
  return (Math.atan2(y, x) * 180) / Math.PI;
}

export default function JourneyMap({ region, summary, results, selectedRound, onSelectRound, unit }: JourneyMapProps) {
  const [world, setWorld] = useState<World | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    loadWorld().then((w) => live && setWorld(w)).catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, []);

  const { path, project } = useMemo(() => {
    const all: Coordinates[] = [...summary.playerRoute, ...summary.intendedRoute, ...results.map((r) => r.localTarget)];
    if (region === "usa") {
      // USA journeys: an Albers conic framed on the whole contiguous US, so the country is always in view.
      const projection = geoAlbers();
      const frame = [...CONTIGUOUS_US_OUTLINE.map(([lon, lat]) => [lon, lat] as [number, number]), ...all.map(lonLat)];
      projection.fitExtent([[32, 32], [W - 32, H - 32]], { type: "MultiPoint", coordinates: frame });
      return { path: geoPath(projection), project: (c: Coordinates) => projection(lonLat(c)) ?? [0, 0] };
    }
    const projection = geoNaturalEarth1().rotate([-centerLongitude(all), 0]);
    projection.fitExtent([[48, 48], [W - 48, H - 48]], { type: "MultiPoint", coordinates: all.map(lonLat) });
    // Never zoom in so far that the continent context disappears.
    const maxScale = W * 0.75;
    if (projection.scale() > maxScale) {
      const center = projection.invert?.([W / 2, H / 2]);
      projection.scale(maxScale);
      if (center) {
        const p = projection(center);
        if (p) projection.translate([projection.translate()[0] + W / 2 - p[0], projection.translate()[1] + H / 2 - p[1]]);
      }
    }
    return { path: geoPath(projection), project: (c: Coordinates) => projection(lonLat(c)) ?? [0, 0] };
  }, [summary, results, region]);

  const playerLine = path({ type: "LineString", coordinates: summary.playerRoute.map(lonLat) }) ?? "";
  const intendedLine = path({ type: "LineString", coordinates: summary.intendedRoute.map(lonLat) }) ?? "";
  const selected = selectedRound ? results[selectedRound - 1] : null;

  return (
    <figure className="w-full">
      <div className="relative overflow-hidden rounded-md border border-line bg-[var(--map-water)]">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-labelledby="journey-map-title journey-map-desc">
          <title id="journey-map-title">Map of your journey compared with the intended route</title>
          <desc id="journey-map-desc">
            {`Your route: ${summary.playerRoute.map((c) => c.name).join(" → ")}. Final drift from the intended destination: ${formatDistance(summary.driftKm, unit)}.`}
          </desc>
          <path d={path(geoGraticule10()) ?? ""} fill="none" stroke="var(--line)" strokeWidth={0.5} />
          {world ? (
            <>
              <path d={path(world.land) ?? ""} fill="var(--map-land)" />
              <path d={path(world.borders) ?? ""} fill="none" stroke="var(--map-border)" strokeWidth={0.8} />
            </>
          ) : (
            !error && <text x={W / 2} y={H / 2} textAnchor="middle" fill="var(--muted)" fontSize={16}>Loading map…</text>
          )}
          <path d={path({ type: "Sphere" }) ?? ""} fill="none" stroke="var(--line-strong)" strokeWidth={1} />

          {/* Routes — great-circle arcs via d3-geo's spherical interpolation */}
          <path d={intendedLine} fill="none" stroke="var(--route-intended)" strokeWidth={2} strokeDasharray="7 6" strokeLinecap="round" />
          <path d={playerLine} fill="none" stroke="var(--bg)" strokeWidth={5} strokeLinejoin="round" />
          <path d={playerLine} fill="none" stroke="var(--route-player)" strokeWidth={2.5} strokeLinejoin="round" />

          {selected && (
            <>
              <path
                d={path({ type: "LineString", coordinates: [lonLat(selected.from), lonLat(selected.guess)] }) ?? ""}
                fill="none" stroke="var(--route-player)" strokeWidth={5} strokeLinecap="round" opacity={0.45}
              />
              <path
                d={path({ type: "LineString", coordinates: [lonLat(selected.from), lonLat(selected.localTarget)] }) ?? ""}
                fill="none" stroke="var(--route-intended)" strokeWidth={1.5} strokeDasharray="2 4"
              />
              <g transform={`translate(${project(selected.localTarget).join(" ")})`} aria-hidden>
                <circle r={9} fill="none" stroke="var(--route-intended)" strokeWidth={2} />
                <path d="M-14 0H-5M5 0H14M0 -14V-5M0 5V14" stroke="var(--route-intended)" strokeWidth={1.5} />
              </g>
              {selected.closestCity.id !== selected.guess.id && (
                <g transform={`translate(${project(selected.closestCity).join(" ")})`} aria-hidden>
                  <path d={MAP_STAR} fill="var(--ink)" stroke="var(--bg)" strokeWidth={1.5} strokeLinejoin="round" />
                  <text x={0} y={22} textAnchor="middle" fontSize={13} fontWeight={600} fill="var(--ink)" paintOrder="stroke" stroke="var(--map-water)" strokeWidth={4} strokeLinejoin="round">
                    {selected.closestCity.name}
                  </text>
                </g>
              )}
            </>
          )}

          {/* Intended waypoints: hollow rings */}
          {summary.intendedRoute.slice(1).map((c, i) => {
            const [x, y] = project(c);
            const last = i === summary.intendedRoute.length - 2;
            return <circle key={`i${i}`} cx={x} cy={y} r={last ? 7 : 5} fill="var(--bg)" stroke="var(--route-intended)" strokeWidth={2} aria-hidden />;
          })}

          {/* Player cities: filled diamonds, selectable */}
          {summary.playerRoute.map((c, i) => {
            const [x, y] = project(c);
            const isStart = i === 0;
            const round = i;
            const isSel = selectedRound === round;
            const r = results[i - 1];
            return (
              <g
                key={`p${c.id}`}
                transform={`translate(${x} ${y})`}
                role={isStart ? undefined : "button"}
                tabIndex={isStart ? undefined : 0}
                aria-label={isStart ? undefined : `Round ${round}: ${c.name}, ${r?.score ?? 0} points. Show details`}
                aria-pressed={isStart ? undefined : isSel}
                onClick={isStart ? undefined : () => onSelectRound(isSel ? null : round)}
                onKeyDown={(e) => {
                  if (!isStart && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onSelectRound(isSel ? null : round);
                  }
                }}
                className={isStart ? undefined : "cursor-pointer outline-none [&:focus-visible>circle.ring]:stroke-[var(--signal)]"}
              >
                <title>{isStart ? `Start: ${c.name}` : `Round ${round}: ${c.name} — ${r?.score} pts`}</title>
                {!isStart && <circle className="ring" r={16} fill="transparent" stroke={isSel ? "var(--ink)" : "transparent"} strokeWidth={1.5} />}
                {isStart ? (
                  <>
                    <circle r={8} fill="var(--ink)" stroke="var(--bg)" strokeWidth={2.5} />
                    <circle r={3} fill="var(--bg)" />
                  </>
                ) : (
                  <rect x={-6} y={-6} width={12} height={12} transform="rotate(45)" fill="var(--route-player)" stroke="var(--bg)" strokeWidth={2} />
                )}
                <text
                  x={0}
                  y={-15}
                  textAnchor="middle"
                  fontSize={isStart ? 14 : 13}
                  fontWeight={600}
                  fill="var(--ink)"
                  paintOrder="stroke"
                  stroke="var(--map-water)"
                  strokeWidth={4}
                  strokeLinejoin="round"
                >
                  {isStart ? c.name : `${round}`}
                </text>
              </g>
            );
          })}
        </svg>
        {error && <p className="absolute inset-x-0 bottom-2 text-center text-xs text-muted">Map boundaries unavailable — routes shown without coastlines.</p>}
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-2">
          <svg width="28" height="8" aria-hidden><line x1="1" y1="4" x2="27" y2="4" stroke="var(--route-player)" strokeWidth="2.5" /></svg>
          Your route
        </span>
        <span className="flex items-center gap-2">
          <svg width="28" height="8" aria-hidden><line x1="1" y1="4" x2="27" y2="4" stroke="var(--route-intended)" strokeWidth="2" strokeDasharray="5 4" /></svg>
          Intended route
        </span>
        <span className="flex items-center gap-1.5"><span aria-hidden className="text-ink">★</span> Best answer (selected round)</span>
        <span>Select a numbered city to inspect that round.</span>
      </figcaption>
    </figure>
  );
}
