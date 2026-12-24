// One sentence per function: what it is for (US-ONB-06). Kept next to the overview, so these texts load with its own
// chunk and not with the initial bundle (DS-08). German UI texts in `function-purposes.de.json`; the keys are the registry ids.
import type { UnlockFunctionId } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./function-purposes.de.json";

const ui = texts(table);

export const FUNCTION_PURPOSES: Record<UnlockFunctionId, string> = {
  today: ui("today"),
  collection: ui("collection"),
  species_catalog: ui("species_catalog"),
  light_zones: ui("light_zones"),
  measuring: ui("measuring"),
  photos: ui("photos"),
  growth: ui("growth"),
  leaf_log: ui("leaf_log"),
  pot_labels: ui("pot_labels"),
  csv_import: ui("csv_import"),
  repot_planner: ui("repot_planner"),
  treatments: ui("treatments"),
  pokedex: ui("pokedex"),
  wishlist: ui("wishlist"),
  discover: ui("discover"),
  equipment: ui("equipment"),
  friends: ui("friends"),
  swapping: ui("swapping"),
  ai_access: ui("ai_access"),
  care_rhythm: ui("care_rhythm"),
  anniversaries: ui("anniversaries"),
  year_in_review: ui("year_in_review"),
};

/** The sentence of a function by its id, `undefined` for an id that has none (a lock row or notice then leaves it out). */
export const purposeOf = (id: string): string | undefined =>
  Object.hasOwn(FUNCTION_PURPOSES, id) ? FUNCTION_PURPOSES[id as UnlockFunctionId] : undefined;
