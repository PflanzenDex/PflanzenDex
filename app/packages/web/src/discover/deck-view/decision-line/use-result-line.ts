import type { Suggestion } from "@pflanzendex/core";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { germanNameOf } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../discover.de.json";
import type { Verdict } from "../../stack/stack-types";

const t = texts(table);

/** The text of the result of each decision, for the line under the card and for the live region: the same words (F-0231, US-QS-10). */
const RESULT_KEY = {
  no: "deck.result.no",
  later: "deck.result.later",
  yes: "deck.result.yes",
} as const;

/** The card of a decision as the line names it: the German name, else the scientific name, which stands in italics (SG-TYPE-06). */
export interface Decided {
  readonly decision: Verdict;
  readonly name: string;
  readonly scientific: boolean;
  /** The number of the decision: the line replays its highlight for a new one and finds its write again. */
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
 * the live region and ends it by itself. Whether "Rückgängig" still works, and whether the line still holds at all, the stack
 * knows (US-ENT-12): a refused write ends it.
 */
export function useResultLine() {
  const hold = useUndo<Decided>();
  const entry = hold.held.find((h) => h.key === HOLD);
  const result: Shown | null = entry ? { ...entry.item, undoable: entry.undoable } : null;
  const show = (card: Suggestion, decision: Verdict, undoable: boolean, n: number) => {
    const german = germanNameOf(card.species, card.germanName);
    const name = german ?? card.species;
    hold.hold(
      [
        {
          key: HOLD,
          group: HOLD,
          item: { decision, name, scientific: german === null, n },
          index: 0,
          undoable,
        },
      ],
      t(RESULT_KEY[decision], { name }),
    );
  };
  return { result, show };
}
