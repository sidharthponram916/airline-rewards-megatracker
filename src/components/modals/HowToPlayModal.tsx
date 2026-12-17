import { Modal } from "./Modal";
import { ratingFor } from "@/lib/game/scoring";
import { RATING_COLOR } from "@/components/game/rating-style";

const SCALE = [
  [950, "950–1,000"],
  [800, "800–949"],
  [600, "600–799"],
  [300, "300–599"],
  [0, "0–299"],
] as const;

export function HowToPlayModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="How to play">
      <div className="space-y-5 text-[15px] leading-relaxed">
        <p className="font-display text-lg">How well can you navigate the world without a map?</p>
        <ol className="list-decimal space-y-2 pl-5 marker:text-muted">
          <li>Choose a region — <strong>World</strong> or <strong>USA</strong>. The <strong>Daily Challenge</strong> gives everyone the same starting city and the same <strong>five</strong> instructions (a direction and a distance), with one official attempt per region each day. <strong>Classic</strong> games are random and unlimited.</li>
          <li>Pick the city you think lies closest to that spot. Type to search; any city in the list counts.</li>
          <li>Wherever you land becomes your next starting point, so small errors add up over the journey.</li>
          <li>You can’t visit the same city twice.</li>
          <li>In Classic, difficulty sets how well-known the starting city is: Easy starts from a famous city, Hard from a lesser-known one. Answers can be any town of 10,000+ people. In USA mode the whole journey stays inside the lower 48 states, with shorter legs.</li>
        </ol>
        <div className="rounded-md border border-line bg-surface/60 p-4">
          <p className="text-xs font-semibold font-mono uppercase tracking-[0.16em] text-muted">Example</p>
          <p className="mt-1">
            From <strong>Paris</strong>, travel <strong className="text-signal-ink">900 km Northeast</strong>. Hamburg (≈745 km, roughly northeast) would be a
            reasonable answer.
          </p>
        </div>
        <div>
          <h3 className="font-semibold">Scoring</h3>
          <p className="mt-1 text-muted">
            Each round is worth up to 1,000 points, based on how far your city is from the target, relative to the distance asked. Missing a
            4,000 km leg by 200 km costs much less than missing a 400 km leg by 200 km.
          </p>
          <ul className="mt-3 grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2">
            {SCALE.map(([min, label]) => {
              const info = ratingFor(min);
              return (
                <li key={min} className="flex items-center gap-2">
                  <span aria-hidden className="flex size-5 items-center justify-center rounded-full text-[11px] text-bg" style={{ background: RATING_COLOR[info.rating] }}>
                    {info.glyph}
                  </span>
                  <span className="font-medium">{info.label}</span>
                  <span className="tabular text-muted">{label}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="text-sm text-muted">
          Directions are the starting heading of the shortest route across the globe (a great circle). Over long distances that path curves
          on flat maps — think like a pilot, not a road atlas. Your three games reset at midnight UTC.
        </p>
      </div>
    </Modal>
  );
}
