import type { SpeciesValues } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ProposalFields } from "./schemas";
import { FIELDS, UNKNOWN, difficultyText, dormancyPhase, growthText, levelText, lux } from "./text";
import table from "./shared.de.json";

const t = texts(table);

/**
 * The label of every field of the proposal form (US-BES-10, issues 2044 and 2045, SG-COPY-03): the proposal form and the
 * review case read their labels from here, so a field has one name in both. The type asks for every key of the form: a
 * new field of the form does not compile until it has a label here. The names of `FIELDS` stay the one source of the
 * words they hold.
 */
export const FIELD_LABELS = {
  latinName: FIELDS.latinName,
  germanName: FIELDS.germanName,
  englishName: FIELDS.englishName,
  familyGerman: FIELDS.familyGerman,
  familyLatin: FIELDS.familyLatin,
  difficulty: FIELDS.difficulty,
  standardLevel: FIELDS.standardLevel,
  lightDemandLux: FIELDS.lightDemandLux,
  softLeaf: t("label.softLeaf"),
  dormancyFrom: FIELDS.dormancyFrom,
  dormancyUntil: FIELDS.dormancyUntil,
  growthMeasure: FIELDS.growthMeasure,
  source: t("label.source"),
  etiolationSigns: FIELDS.etiolationSigns,
  successCriteria: FIELDS.successCriteria,
  locationHint: t("label.locationHint"),
  wateringHint: t("label.wateringHint"),
  substrate: t("label.substrate"),
  pruning: t("label.pruning"),
  growthHacks: t("label.growthHacks"),
  synonyms: FIELDS.synonyms,
  botanicalStory: t("label.botanicalStory"),
} as const satisfies Record<keyof ProposalFields, string>;

/** The two parts of the case page that show the fields of a proposal (US-BES-10): the names and short facts, then the texts. */
export type FieldSection = "facts" | "texts";

export interface FieldRow {
  readonly id: string;
  readonly label: string;
  readonly section: FieldSection;
  /** The fields of the form this row shows. A test fails when a field of the form is in no row. */
  readonly keys: readonly (keyof ProposalFields)[];
  /** The row shows "unbekannt" while its value is unknown (P-08); any other row shows only when it is filled. */
  readonly always: boolean;
  /** The value as text; `null` when it is empty. */
  readonly text: (species: SpeciesValues) => string | null;
}

const filled = (value: string | null): string | null =>
  value === null || value.trim() === "" ? null : value;
/** A formatted value of the catalog helpers: their "unbekannt" is an empty value here. */
const known = (value: string): string | null => (value === UNKNOWN ? null : value);

/** A row: its id and label are those of its first field unless `extra` names them; `always` rows show "unbekannt" when unknown. */
const row = (
  section: FieldSection,
  keys: readonly [keyof ProposalFields, ...(keyof ProposalFields)[]],
  text: FieldRow["text"],
  extra: { id?: string; label?: string; always?: boolean } = {},
): FieldRow => ({
  id: extra.id ?? keys[0],
  label: extra.label ?? FIELD_LABELS[keys[0]],
  section,
  keys,
  always: extra.always ?? false,
  text,
});

/**
 * The rows of the review case, in the order they stand on the page. "Angaben" holds the names, the families and the short
 * facts (the German name directly under the Latin name of the title); "Beschreibung" holds the free texts, the hints, the
 * synonyms, the story and the soft-leaf flag (US-BES-10, assumption of issue 2044).
 */
export const FIELD_ROWS: readonly FieldRow[] = [
  row("facts", ["germanName"], (s) => filled(s.germanName)),
  row("facts", ["englishName"], (s) => filled(s.englishName)),
  row("facts", ["familyGerman"], (s) => filled(s.familyGerman)),
  row("facts", ["familyLatin"], (s) => filled(s.familyLatin)),
  row("facts", ["difficulty"], (s) => known(difficultyText(s.difficulty)), { always: true }),
  row("facts", ["standardLevel"], (s) => known(levelText(s.standardLevel)), { always: true }),
  row("facts", ["lightDemandLux"], (s) => known(lux(s.lightDemandLux)), { always: true }),
  row("facts", ["dormancyFrom", "dormancyUntil"], (s) => known(dormancyPhase(s)), {
    id: "dormancy",
    label: t("label.dormancy"),
    always: true,
  }),
  row("facts", ["growthMeasure"], (s) => known(growthText(s.growthMeasure)), { always: true }),
  row("facts", ["source"], (s) => filled(s.source), { always: true }),
  row("texts", ["etiolationSigns"], (s) => filled(s.etiolationSigns), { always: true }),
  row("texts", ["successCriteria"], (s) => filled(s.successCriteria), { always: true }),
  row("texts", ["locationHint"], (s) => filled(s.locationHint)),
  row("texts", ["wateringHint"], (s) => filled(s.wateringHint)),
  row("texts", ["substrate"], (s) => filled(s.substrate)),
  row("texts", ["pruning"], (s) => filled(s.pruning)),
  row("texts", ["growthHacks"], (s) => filled(s.growthHacks)),
  row("texts", ["synonyms"], (s) => (s.synonyms.length === 0 ? null : s.synonyms.join(", "))),
  row("texts", ["botanicalStory"], (s) => filled(s.botanicalStory)),
  row("texts", ["softLeaf"], (s) =>
    typeof s.softLeaf === "boolean" ? t(s.softLeaf ? "soft.yes" : "soft.no") : null,
  ),
];

/**
 * The text a row shows: its value, "unbekannt" for an unknown value of a row that always shows, otherwise `null` (P-08). The
 * values are those of a species or of an earlier version of a rejected proposal (US-BES-10).
 */
export function rowValue(fieldRow: FieldRow, species: SpeciesValues): string | null {
  return fieldRow.text(species) ?? (fieldRow.always ? UNKNOWN : null);
}
