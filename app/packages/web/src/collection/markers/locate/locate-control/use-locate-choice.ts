import { useState } from "react";
import type { LightLocation } from "@pflanzendex/core";

/** The id the select starts on (SG-FORM-04): the current location by its name, else the only location of the account, else none. */
function startChoice(
  locations: readonly LightLocation[],
  current: string | null | undefined,
): string {
  const here = current ? locations.find((s) => s.name === current) : undefined;
  if (here) return here.id;
  return !current && locations.length === 1 ? (locations[0]?.id ?? "") : "";
}

/**
 * The choice of the location select and what follows from it (issue 1889, F-0042, SG-BTN-05). The keeper's pick counts for the
 * place it was made at: when the plant stands somewhere else (a write came back, another device moved it) the select starts on
 * that place again, not on a stale choice. "The same" is the id of the place the plant stands at (of two locations with one name
 * only the first is it), and `reasonKey` names why "Standort setzen" waits: no choice yet, or the choice is where the plant is.
 * `changed`: the select holds a choice other than the one it started on, which no write has taken yet (SG-FORM-06).
 */
export function useLocateChoice(
  locations: readonly LightLocation[],
  current: string | null | undefined,
) {
  const [picked, setPicked] = useState<{ from: string | null | undefined; id: string } | null>(
    null,
  );
  // A pick of an earlier place is dropped at once (state adjusted while rendering), so it cannot come back with that place.
  if (picked !== null && picked.from !== current) setPicked(null);
  const start = startChoice(locations, current);
  const choice = picked === null ? start : picked.id;
  const chosen = locations.find((s) => s.id === choice);
  const currentId = current ? locations.find((s) => s.name === current)?.id : undefined;
  const same = chosen !== undefined && chosen.id === currentId;
  const reasonKey = chosen === undefined ? "reasonNone" : same ? "reasonSame" : null;
  return {
    choice,
    chosen,
    same,
    reasonKey,
    changed: choice !== start,
    pick: (id: string) => setPicked({ from: current, id }),
  } as const;
}
