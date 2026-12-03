import type { Suggestion } from "@pflanzendex/core";
import { useRef } from "react";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { germanNameOf } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../discover.de.json";

const t = texts(table);

/** What the keeper decided on a card (US-ENT-04): "Wünschen" and "Kein Interesse" are written at once, "Später" writes nothing. */
export type Decision = "no" | "later" | "yes";

/** The text of the result of each decision, for the line under the card and for the live region: the same words (F-0231, US-QS-10). */
const RESULT_KEY = {
  no: "deck.result.no",
  later: "deck.result.later",
  yes: "deck.result.yes",
} as const;

/** The card of a decision as the line names it: the German name, else the scientific name, which stands in italics (SG-TYPE-06). */
export interface Decided {
  readonly decision: Decision;
  readonly name: string;
  readonly scientific: boolean;
  /** Counts each result, so the line replays its highlight for a repeated one. */
  readonly n: number;
}

/** The result line under the card: what the last decision was, and whether "Rückgängig" can still take it back (F-0231). */
export interface Shown extends Decided {
  readonly undoable: boolean;
}

/** The one place of the result line in the undo window of the shared hold (SG-FEED-03): a new decision replaces the last. */
const HOLD = "decision";

/**
 * The result line of the last decision (F-0231, SG-FEED-03): the shared hold keeps it for the undo window, tells it once to
 * the live region and ends it by itself. `canUndo` is true while a "Wünschen" or "Kein Interesse" that wrote something can
 * still be taken back.
 */
export function useResultLine() {
  const hold = useUndo<Decided>();
  const count = useRef(0);
  const entry = hold.held.find((h) => h.key === HOLD);
  const result: Shown | null = entry ? { ...entry.item, undoable: entry.undoable } : null;
  const show = (card: Suggestion, decision: Decision, undoable: boolean) => {
    const german = germanNameOf(card.species, card.germanName);
    const name = german ?? card.species;
    count.current += 1;
    hold.hold(
      [
        {
          key: HOLD,
          group: HOLD,
          item: { decision, name, scientific: german === null, n: count.current },
          index: 0,
          undoable,
        },
      ],
      t(RESULT_KEY[decision], { name }),
    );
  };
  return {
    result,
    canUndo: result?.undoable === true,
    show,
    end: () => hold.release(HOLD),
  };
}
