// The longer lists of free texts an area read marks as data (FR-KI-07), used by `AREA_READS`. A species name is one too: a
// proposal of another keeper can become a species of the shared catalog.

/** The free texts of an equipment record (DM-EQU-01): what the keeper typed. */
export const EQUIPMENT_TEXTS = [
  "name",
  "manufacturer",
  "model",
  "productId",
  "note",
  "material",
  "lifetimeValue",
  "lifetimeSource",
  "agentLink",
];

/** A care profile entry (US-BES-09): the species names, those of a merged target included, and the watering hint. */
export const CARE_PROFILE_TEXTS = [
  "speciesName",
  "speciesLatinName",
  "speciesGermanName",
  "wateringHint",
  "mergedInto.speciesName",
  "mergedInto.speciesLatinName",
  "mergedInto.speciesGermanName",
];

/** The open wishes (US-WUN-01): each wish, and the ones beside the list that share a name (`duplicates`). */
export const WISH_CANDIDATE_TEXTS = [
  "name",
  "german",
  "title",
  "reasoning",
  "duplicates[].name",
  "duplicates[].german",
  "duplicates[].title",
];
