import { useState, type ReactNode } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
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
 * cannot measure shows neither. "Gießen" is the slot of `monitoring`: it turns into "Rückgängig" in its own place for the undo
 * window (issue 3069, owner decision 2026-12-22), so no line is reserved under the row (SG-SHAPE-09). The row wraps (the buttons
 * share it and move to the next row at 200 % text, NFR-13) and every button keeps its 44 px; the narrow padding keeps the
 * three equally wide at 360 px with "Rückgängig" in one of them. What "Gießen" has to say beyond its own label ("Zuletzt
 * gegossen: heute", a refusal) is drawn right below the row (`ResultHost`).
 */
export function QuickActions(props: {
  card: SpecimenCard;
  onMeasure?: (() => void) | undefined;
  onPhoto?: (() => void) | undefined;
  /** The button "Gießen" of the slot (`ResultHost`: what it says beyond its label is drawn below the row). */
  water?: ReactNode;
}) {
  const { card } = props;
  // The host is a state, not a ref, so the slot gets it as soon as it has mounted (a portal needs the element itself).
  const [resultHost, setResultHost] = useState<HTMLElement | null>(null);
  return (
    // `mb-3` and the gap of the page are the 24 px to the tabs; the line "Zuletzt gegossen" lies over them (SG-SHAPE-09).
    <div className="relative mb-3">
      <div
        role="group"
        aria-label={t("overview.quickLabel")}
        className="flex flex-wrap gap-2 [&>button]:grow [&>button]:basis-1/4 [&>button]:px-2"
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
      <div ref={setResultHost} />
    </div>
  );
}
