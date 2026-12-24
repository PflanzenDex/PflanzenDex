import { Button } from "@/shared/ui/button";
import { LINE_HIT } from "@/shared/feedback/line-hit";
import { overCardSurface } from "@/shared/patterns/elements/swipe-card/over-card/over-card";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import table from "../../discover.de.json";
import type { Shown } from "./use-result-line";

const t = texts(table);

/** Stands where the name goes, so the sentence of the table is cut around it and the name can be set in italics. */
const NAME = "\u0000";

const SENTENCE = {
  yes: "deck.result.yes",
  no: "deck.result.no",
  later: "deck.result.later",
} as const;

/**
 * The result of the last decision, with its "Rückgängig" while the undo window is open (F-0231, SG-FEED-03, US-ENT-04):
 * "{Name} auf der Wunschliste · Rückgängig", "{Name} verworfen · Rückgängig" or "{Name} übersprungen" (a "Später" moves the
 * species back and has no "Rückgängig", US-ENT-12). While a card is shown the line lies over the top of the stack, where the decided
 * card stood (`over`, `OverCard`): it reserves no room and moves nothing (SG-FEED-05, SG-SHAPE-09), its text wraps at any
 * length, and it covers the picture and no control. After the last card it stands in the flow under the end card. It never
 * takes the focus (the next card's heading has it, SC 2.4.3): the button is the next stop of the keyboard after the card, and
 * a screen reader hears the result once from the shared live region, not from the line. The button keeps its 44 px hit area
 * through `LINE_HIT` and is named by its visible word, as the page's tests and the shortcut overview name it. The name of a
 * species without a German name is the scientific name in italics (SG-TYPE-06); the shared `UndoRow` takes plain text only,
 * so the line is built here from the same parts.
 */
export function DecisionLine(props: {
  result: Shown | null;
  onUndo: () => void;
  /** The line lies over a card: it takes the card surface, and the room of its button's hit area. */
  over?: boolean;
}) {
  const { result } = props;
  return (
    <div
      data-decision-line=""
      className={cn(
        "text-center text-sm",
        props.over === true && result !== null && cn(overCardSurface, "py-3"),
      )}
    >
      {result && <Result result={result} onUndo={props.onUndo} />}
    </div>
  );
}

function Result(props: { result: Shown; onUndo: () => void }) {
  const { result } = props;
  const [before = "", after = ""] = t(SENTENCE[result.decision], { name: NAME }).split(NAME);
  return (
    // `n` replays the highlight of a repeated result (SG-MOTION-07).
    <p key={result.n} className="m-0 animate-changed break-words [overflow-wrap:anywhere]">
      <span className="font-semibold">
        {before}
        {result.scientific ? <i className={SCIENTIFIC}>{result.name}</i> : result.name}
        {after}
      </span>
      {result.undoable && (
        <>
          {" · "}
          <Button
            type="button"
            variant="plain"
            size="sm"
            needsNetwork
            className={cn("px-2 font-semibold", LINE_HIT)}
            onClick={props.onUndo}
          >
            {t("deck.undo")}
          </Button>
        </>
      )}
    </p>
  );
}
