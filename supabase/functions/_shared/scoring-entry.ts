// Bundle entry for the submit-daily Edge Function (built by scripts/build-edge.mts into
// scoring.mjs). Bundling the dataset keeps the function's scoring in lockstep with the frontend
// built from the same commit and avoids a dataset fetch on cold start.
import raw from "../../../public/data/cities.v1.json";
import { parseDataset, type RawDataset } from "@/lib/data/dataset";
import { CityIndex } from "@/lib/geography/nearest-city";
import { scoreDailySubmission } from "@/lib/official/score-daily";

let index: CityIndex | null = null;

export function scoreDaily(body: unknown, now?: Date) {
  index ??= new CityIndex(parseDataset(raw as RawDataset));
  return scoreDailySubmission(index, body, now);
}
