import { Button } from "@/shared/ui/button";
import { LINE_HIT } from "@/shared/feedback/line-hit";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import table from "../../discover.de.json";
import type { Shown } from "./use-result-line";

const t = texts(table);

/** Stands where the name goes, so the sentence of the table is cut around it and the name can be set in italics. */
const NAME = "\u0000";

/**
 * The room below the line. The hit area of "Rückgängig" hangs half of 44 px minus one line (12 px at the normal size, `LINE_HIT`)
 * past the last line, and the button stands on that line when the result wraps. The 8 px gap of the column and the top edge of the
 * decision row (1 px border, 8 px padding) put 17 px below the line, which leaves 5 px between the hit area and the first
 * decision button (measured). 4 px of room below the line make that 9 px, not less than the 8 px between two targets (SG-TOUCH-01,
 * issue 2769 item 4). The hang shrinks as the text grows, so the room holds at every size; the line's own box does not grow, so
 * the result moves nothing.
 */
const ROOM_BELOW = "mb-1";

const SENTENCE = {
  yes: "deck.result.yes",
  no: "deck.result.no",
  later: "deck.result.later",
} as const;

/**
 * The result of the last decision in one line under the card, with its "Rückgängig" while the undo window is open
 * (F-0231, SG-FEED-03, US-ENT-04): "{Name} auf der Wunschliste · Rückgängig", "{Name} verworfen · Rückgängig" or "{Name}
 * übersprungen" (a "Später" writes nothing, so it has nothing to take back). The room of three text lines is reserved from the
 * first card on, so a result moves nothing (SG-FEED-05): a long name with its words wraps to a second line at 360 px (measured:
 * with one reserved line the card of 407 px became 387 px when the result came, and grew back when it went). A name of 47
 * characters (the design check asks for 33 to 48, issue 2769 item 3) with "auf der Wunschliste" and "Rückgängig" is 548 to 616 px
 * wide at 15 px in the fonts of the browsers that run the catalog, and the column is 328 px: it fills two lines and wraps to a
 * third as soon as the font is a little wider or a word does not fit the end of a line (measured: two lines in Figtree and
 * Liberation Sans, three in IPAGothic, where the row moved by 20 px), so two lines of room are too few. The button keeps its 44 px
 * hit area through `LINE_HIT`. At 200 % text the same words wrap to three or four lines (measured by the lead: 120 to 160 px),
 * so the room follows the text size: four lines at large text, and the buttons below do not move (`large`, issue 1989).
 * The line lies above the stack and above the decision row (`z-20`, the row is `z-10`), so neither covers the button. It never takes
 * the focus (the next card's heading has it, SC 2.4.3): the button is the next stop of the keyboard after the card, and a
 * screen reader hears the result once from the shared live region, not from the line. The button is named by its visible
 * word, as the page's tests and the shortcut overview name it. The name of a species without a German name is the
 * scientific name in italics (SG-TYPE-06); the shared `UndoRow` takes plain text only, so the line is built here from the same parts.
 */
export function DecisionLine(props: {
  result: Shown | null;
  onUndo: () => void;
  /** Large text (200 %): the room is four lines, because the same words wrap to three or four of them (`useLargeText`). */
  large: boolean;
}) {
  const { result } = props;
  return (
    <div
      data-decision-line=""
      className={cn(
        "relative z-20 text-center text-sm",
        ROOM_BELOW,
        props.large ? "min-h-[4lh]" : "min-h-[3lh]",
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
