import { useCallback, useRef } from "react";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useUndo } from "../undo-row/use-undo";

/** What the undo of a held change sets back, and the count that replays the highlight of a repeated result. */
interface Before<V> {
  readonly value: V;
  readonly n: number;
}

/** The held change of one item: the count that replays the highlight, and the undo. */
export interface ChangeResult {
  readonly n: number;
  /** The value from before, when it is a text: the choice of the control that carries it gets the focus back (US-QS-15). */
  readonly before?: string | undefined;
  readonly onUndo: () => void;
}

/**
 * The changes of single items that show in place with their undo (SG-FEED-01, SG-FEED-03, SG-FEED-04, US-QS-32): a control
 * that saves one value of an item (a lamp's state, the supply of a consumable) holds the value from before for the undo
 * window, its `ChangeLine` shows "Rückgängig" at the end of the label row, and the shared live region says the result once.
 * The write itself stays with the caller and must be quiet, so the result is heard once (SG-FEED-02).
 */
export function useChangeUndo<V>() {
  const undo = useUndo<Before<V>>();
  const announce = useAnnounce();
  const count = useRef(0);
  const { hold: holdEntries, release, held } = undo;

  /** Holds the change of the item `key` after the server saved it: its row offers the undo, the live region says `said`. */
  const hold = useCallback(
    (key: string, before: V, said: string) => {
      count.current += 1;
      const item = { value: before, n: count.current };
      holdEntries([{ key, group: key, item, index: 0, undoable: true }], said);
    },
    [holdEntries],
  );

  /**
   * The result of the item `key`, or `null` when none is held. Its undo ends the hold and writes the value from before
   * through `revert`; a saved undo is said once as `undone`, a refused one says nothing as done (the refusal shows where
   * the write was made, P-10).
   */
  const resultOf = (
    key: string,
    revert: (before: V) => Promise<boolean>,
    undone: string,
  ): ChangeResult | null => {
    const entry = held.find((h) => h.key === key);
    if (!entry) return null;
    return {
      n: entry.item.n,
      before: typeof entry.item.value === "string" ? entry.item.value : undefined,
      onUndo: () => {
        release(key);
        void revert(entry.item.value).then((saved) => {
          if (saved) announce?.announce(undone);
        });
      },
    };
  };

  return { hold, resultOf };
}
