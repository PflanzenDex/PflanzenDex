// Which plants are chosen for "Mehrere eintragen" (US-BES-20): ticked by hand or by a preselection (a location, a light
// zone, the due list). A preselection follows its own list, so a due list that arrives late ticks its plants when it is
// there; the first tick by hand goes on from what the preselection chose.
import { useState } from "react";
import type { SpecimenCard } from "@pflanzendex/core";

export type Preselection = "hand" | "due" | `location:${string}` | `zone:${string}`;

const LOCATION = "location:";
const ZONE = "zone:";

interface State {
  readonly pre: Preselection;
  /** The ticks of "by hand"; a preselection has none of its own. */
  readonly ids: ReadonlySet<string>;
}

function isIn(state: State, card: SpecimenCard, due: ReadonlySet<string> | undefined): boolean {
  if (state.pre === "hand") return state.ids.has(card.id);
  if (state.pre === "due") return due?.has(card.id) ?? false;
  if (state.pre.startsWith(LOCATION)) return card.location === state.pre.slice(LOCATION.length);
  return card.lightZone === state.pre.slice(ZONE.length);
}

export function useBatchChoice(
  cards: readonly SpecimenCard[],
  due: ReadonlySet<string> | undefined,
) {
  const [state, setState] = useState<State>({ pre: "hand", ids: new Set() });
  const chosen = cards.filter((card) => isIn(state, card, due));
  const byHand = (ids: Iterable<string>) => setState({ pre: "hand", ids: new Set(ids) });
  const chosenIds = new Set(chosen.map((card) => card.id));
  return {
    preselection: state.pre,
    chosen,
    chosenIds,
    preselect: (pre: Preselection) =>
      pre === "hand" ? byHand(chosenIds) : setState({ pre, ids: new Set() }),
    toggle: (card: SpecimenCard) => {
      const next = new Set(chosenIds);
      if (!next.delete(card.id)) next.add(card.id);
      byHand(next);
    },
    chooseAll: (all: boolean) => byHand(all ? cards.map((card) => card.id) : []),
    /** After a write only the plants that could not be logged stay ticked. */
    keep: byHand,
  };
}

export type BatchChoice = ReturnType<typeof useBatchChoice>;
