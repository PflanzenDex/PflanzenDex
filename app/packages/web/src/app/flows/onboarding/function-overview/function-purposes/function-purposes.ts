// One sentence per function: what it is for (US-ONB-06). Kept next to the overview, so these texts load with its own
// chunk and not with the initial bundle (DS-08). German UI texts in `function-purposes.de.json`; the keys are the registry ids.
import type { UnlockFunctionId } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./function-purposes.de.json";

const ui = texts(table);

export const FUNCTION_PURPOSES: Record<UnlockFunctionId, string> = {
  today: ui("purpose.today"),
  collection: ui("purpose.collection"),
  species_catalog: ui("purpose.speciesCatalog"),
  light_zones: ui("purpose.lightZones"),
  measuring: ui("purpose.measuring"),
  photos: ui("purpose.photos"),
  growth: ui("purpose.growth"),
  leaf_log: ui("purpose.leafLog"),
  variegation: ui("purpose.variegation"),
  pot_labels: ui("purpose.potLabels"),
  csv_import: ui("purpose.csvImport"),
  batch_actions: ui("purpose.batchActions"),
  repot_planner: ui("purpose.repotPlanner"),
  treatments: ui("purpose.treatments"),
  pokedex: ui("purpose.pokedex"),
  wishlist: ui("purpose.wishlist"),
  discover: ui("purpose.discover"),
  equipment: ui("purpose.equipment"),
  friends: ui("purpose.friends"),
  swapping: ui("purpose.swapping"),
  ai_access: ui("purpose.aiAccess"),
  care_rhythm: ui("purpose.careRhythm"),
  anniversaries: ui("purpose.anniversaries"),
  year_in_review: ui("purpose.yearInReview"),
};

/** The sentence of a function by its id, `undefined` for an id that has none (a lock row or notice then leaves it out). */
export const purposeOf = (id: string): string | undefined =>
  Object.hasOwn(FUNCTION_PURPOSES, id) ? FUNCTION_PURPOSES[id as UnlockFunctionId] : undefined;
