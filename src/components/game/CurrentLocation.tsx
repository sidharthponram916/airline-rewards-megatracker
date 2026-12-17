import type { City, Region } from "@/types";
import { PlaceFlag, placeName } from "./PlaceFlag";

export function CurrentLocation({ city, region, label = "You are in" }: { city: City; region: Region; label?: string }) {
  const place = placeName(city, region);
  return (
    <div className="text-center">
      <p className="text-[11px] font-semibold font-mono uppercase tracking-[0.18em] text-muted">{label}</p>
      <h2 className="mt-1 font-display text-2xl font-semibold leading-tight text-ink sm:text-[1.7rem]">
        {city.name}, <span className="font-normal">{place}</span> <PlaceFlag city={city} region={region} label={`Flag of ${place}`} />
      </h2>
    </div>
  );
}
