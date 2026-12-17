import type { City, Region } from "@/types";
import { countryFlag, usStateFlagUrl } from "@/lib/data/flags";

/** Where a city is, as shown to players: its state in USA mode, otherwise its country. */
export function placeName(city: City, region: Region): string {
  return region === "usa" && city.admin1 ? city.admin1 : city.countryName;
}

interface PlaceFlagProps {
  city: City;
  region: Region;
  /** Accessible label; when omitted the flag is decorative. */
  label?: string;
  className?: string;
}

/** State flag image in USA mode, country flag emoji otherwise. */
export function PlaceFlag({ city, region, label, className = "" }: PlaceFlagProps) {
  const src = region === "usa" ? usStateFlagUrl(city.admin1) : null;
  if (src) {
    return (
      // Tiny static local images; next/image optimisation would add nothing here.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={label ?? ""}
        aria-hidden={label ? undefined : true}
        className={`inline-block h-[0.8em] w-auto rounded-[2px] align-[-0.05em] ring-1 ring-line ${className}`}
      />
    );
  }
  return label ? (
    <span role="img" aria-label={label} className={className}>
      {countryFlag(city.countryCode)}
    </span>
  ) : (
    <span aria-hidden className={className}>
      {countryFlag(city.countryCode)}
    </span>
  );
}
