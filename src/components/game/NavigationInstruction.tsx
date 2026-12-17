import type { DistanceUnit, NavigationInstruction as Instruction } from "@/types";
import { compassPointName } from "@/lib/geography/bearing";
import { formatInstructionDistance } from "@/lib/format";

export function NavigationInstruction({ instruction, unit, prompt = true }: { instruction: Instruction; unit: DistanceUnit; prompt?: boolean }) {
  return (
    <div className="text-center">
      <p className="font-display text-[1.9rem] font-semibold leading-none tracking-tight text-ink sm:text-4xl" aria-live="polite">
        <span className="tabular">{formatInstructionDistance(instruction.distanceKm, unit)}</span>{" "}
        <span className="text-signal-ink">{compassPointName(instruction.direction)}</span>
      </p>
      {prompt && <p className="mt-2 text-sm text-muted">Which city would take you closest to this destination?</p>}
    </div>
  );
}
