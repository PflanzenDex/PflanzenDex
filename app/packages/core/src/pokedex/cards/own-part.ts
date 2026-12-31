import type { CaughtSpecies } from "../types";

/** What the own ownership adds to the card of a species (US-POK-01, US-VAR-02); `cultivars` only when there are some. */
export const ownPart = (mine: CaughtSpecies | undefined) => ({
  state: mine ? ("caught" as const) : ("missing" as const),
  caughtDate: mine ? mine.caughtDate : null,
  specimenCount: mine ? mine.specimenCount : 0,
  ...(mine?.cultivars ? { cultivars: mine.cultivars } : {}),
});
