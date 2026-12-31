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

/**
 * A care profile entry (US-BES-09): the species names, those of a merged target included, the watering hint and the
 * keeper's own hints (`profile.ownHints`, the layered value's own and effective text).
 */
export const CARE_PROFILE_TEXTS = [
  "speciesName",
  "speciesLatinName",
  "speciesGermanName",
  "wateringHint",
  "profile.ownHints",
  "mergedInto.speciesName",
  "mergedInto.speciesLatinName",
  "mergedInto.speciesGermanName",
];

/**
 * The open wishes (US-WUN-01): each wish, the texts that embed a zone name (zone names are the keeper's and renamable),
 * the hint and the unfit wishes beside the list, and the ones beside the list that share a name (`duplicates`).
 */
export const WISH_CANDIDATE_TEXTS = [
  "name",
  "german",
  "title",
  "reasoning",
  "zoneText",
  "priority.text",
  "zone.name",
  "duplicates[].name",
  "duplicates[].german",
  "duplicates[].title",
  "hint.text",
  "unfit[].title",
  "unfit[].zone",
  "unfit[].reason",
  "zones[].name",
  "replenishment.zones[].name",
  "replenishment.zones[].text",
];

/** The wishes bought and discarded: the name, the title and the German name (catalog or keeper text). */
export const WISH_TEXTS = ["name", "title", "german"];

/**
 * The caught species (POK) and the unidentified specimens beside them: a Latin name is a catalog text, a species
 * proposal of a keeper can become one (FR-KI-07), so can the names of a cultivar (US-VAR-02); a specimen name is the
 * keeper's.
 */
export const POKEDEX_OWNERSHIP_TEXTS = [
  "germanName",
  "familyGerman",
  "species",
  "genus",
  "chips",
  "familyLatin",
  "cultivars[].latinName",
  "cultivars[].germanName",
  "unidentified[].specimenName",
  "unidentified[].latinName",
  "unidentified[].text",
];

/** A collector card (POK): the German and Latin names of the species and its family, the summary and the photo credit. */
export const POKEDEX_CARD_TEXTS = [
  "germanName",
  "germanNameFull",
  "familyGerman",
  "summary",
  "imageCredit.author",
  "species",
  "genus",
  "family",
  "cultivars[].latinName",
  "cultivars[].germanName",
];

/** The overview of the achievements (ACH): the specimen names of the first step and of every open step. */
export const ACHIEVEMENT_TEXTS = [
  "firstStep.specimenName",
  "groups[].earned[].specimenName",
  "groups[].open[].specimenName",
  "groups[].open[].nextStep.specimenName",
];

/** The light distribution (BES): the zone names, which the keeper renames, in the rows, the counts and the hint text. */
export const LIGHT_DISTRIBUTION_TEXTS = [
  "overview.rows[].speciesName",
  "overview.rows[].germanName",
  "overview.rows[].zone.name",
  "distribution.zones[].zone.name",
  "distribution.thinnest[].name",
  "distribution.hint.text",
];

/** The difficulty rows (BES): the species names and care texts, the zone name and the family names. */
export const DIFFICULTY_TEXTS = [
  "speciesName",
  "botanicalName",
  "familyGerman",
  "familyLatin",
  "zone.name",
  "wateringHint",
  "substrate",
  "pruning",
  "successCriteria",
];

/** A collection hint: the specimen name, and the text and next action that name the specimen and its location. */
export const HINT_TEXTS = ["specimenName", "text", "nextAction"];
