import type { Rating } from "@/types";

export const RATING_COLOR: Record<Rating, string> = {
  exceptional: "var(--rate-exceptional)",
  great: "var(--rate-great)",
  good: "var(--rate-good)",
  "off-course": "var(--rate-off)",
  lost: "var(--rate-lost)",
};
