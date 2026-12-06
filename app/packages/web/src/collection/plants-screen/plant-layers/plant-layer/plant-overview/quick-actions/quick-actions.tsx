import { useState, type ReactNode } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../plant-layers.de.json";
import { ResultHost } from "../../plant-layer.slot";

const t = texts(table);

/** The filled action of the layer (SG-BTN-02): measuring, the first thing next to a plant (P-11, US-QS-23). */
export function MeasureButton(props: { card: SpecimenCard; onMeasure: () => void }) {
  return (
    <Button
      type="button"
      aria-label={t("overview.measureLabel", { name: props.card.name })}
      onClick={props.onMeasure}
    >
      {t("overview.measure")}
    </Button>
  );
}

/**
 * The quick actions of a plant at the top of its page (US-QS-23, US-QS-15, US-QS-32, SG-SHEET-08, owner decision 2026-11-22,
 * issue 2424): "Messen" filled, "Gießen" and "Foto" tinted (SG-BTN-01, SG-BTN-02), above the tabs on every tab, so nothing moves
 * when the tab changes. "Messen" and "Foto" open the measure sheet, "Foto" with the photo picker started (`onPhoto`); a page that
 * cannot measure shows neither. "Gießen" is the slot of `monitoring`; its result is drawn into the line directly below the row
 * (issue 2536): "Gegossen heute · Rückgängig" or "Zuletzt gegossen: heute". "Gießen" keeps the focus (SG-FEED-03, SG-FEED-05, issue
 * 2535). With a "Gießen" slot the line keeps the height of one text line at rest (`min-h-[1lh]` with `text-sm`, as `ChangeLine`,
 * issue 2734), so a result does not move what stands below (SG-FEED-05). Without a slot the line is empty and hidden
 * (`empty:hidden`) and takes no place. It is no live region: the shared live region says the result (SG-FEED-04, DS-69). The row
 * wraps (the buttons share it and move to the next row at 200 % text, NFR-13) and every button keeps its 44 px. The calm note of
 * the first plant (US-ONB-07) stands under the line.
 */
export function QuickActions(props: {
  card: SpecimenCard;
  onMeasure?: (() => void) | undefined;
  onPhoto?: (() => void) | undefined;
  /** The button "Gießen" of the slot; it draws its result into the line under the row (`ResultHost`). */
  water?: ReactNode;
  note?: ReactNode;
}) {
  const { card } = props;
  // The line is a state, not a ref, so the slot gets it as soon as it has mounted (a portal needs the element itself).
  const [resultHost, setResultHost] = useState<HTMLElement | null>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div
        role="group"
        aria-label={t("overview.quickLabel")}
        className="flex flex-wrap gap-2 [&>button]:grow [&>button]:basis-1/4"
      >
        {props.onMeasure ? <MeasureButton card={card} onMeasure={props.onMeasure} /> : null}
        <ResultHost.Provider value={resultHost}>{props.water}</ResultHost.Provider>
        {props.onPhoto ? (
          <Button
            type="button"
            variant="tinted"
            aria-label={t("overview.photoLabel", { name: card.name })}
            onClick={props.onPhoto}
          >
            {t("overview.photo")}
          </Button>
        ) : null}
      </div>
      {/* `mt-3`: the 44 px hit area of "Rückgängig" hangs 12 px over this line (`LINE_HIT`) and keeps 8 px from the buttons (SG-TOUCH-01). */}
      <div
        ref={setResultHost}
        className={cn("text-sm", props.water ? "mt-3 min-h-[1lh]" : "empty:hidden")}
      />
      {props.note}
    </div>
  );
}
