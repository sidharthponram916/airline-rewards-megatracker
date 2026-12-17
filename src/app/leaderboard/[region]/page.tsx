import type { Metadata } from "next";
import { Leaderboard } from "@/components/game/Leaderboard";
import { REGION_LABEL } from "@/lib/data/difficulty";
import { REGIONS, type Region } from "@/types";

export const dynamicParams = false;

export function generateStaticParams() {
  return REGIONS.map((region) => ({ region }));
}

export async function generateMetadata({ params }: { params: Promise<{ region: Region }> }): Promise<Metadata> {
  return { title: `Daily leaderboard · ${REGION_LABEL[(await params).region].name} — Compass` };
}

export default async function Page({ params }: { params: Promise<{ region: Region }> }) {
  return <Leaderboard region={(await params).region} />;
}
