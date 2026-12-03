import { useState } from "react";

/**
 * The wishes saved in this visit of Entdecken, over all its decks (F-0237, US-ENT-01): the first deck starts a visit and
 * "Neuer Stapel" goes on, so the end line counts the whole visit and not only the last deck. The page makes a new `DeckView`
 * for each deck number, so the count lives here and not in its state; a return to Entdecken starts at deck 1 and so at 0.
 */
let visitSaved = 0;

/** The count of the visit and the way to change it: `count(1)` for a saved "Wünschen", `count(-1)` when it is taken back. */
export function useVisitSaved(deck: number): [number, (delta: number) => void] {
  const [saved, setSaved] = useState(() => {
    if (deck <= 1) visitSaved = 0;
    return visitSaved;
  });
  const count = (delta: number) => {
    visitSaved += delta;
    setSaved(visitSaved);
  };
  return [saved, count];
}
