// The fields of a drafted wish and of a drafted species profile, one line each (US-KI-09, KI-R3, issue 3410): the keeper
// adopts all of them with one tap. A field the draft leaves out is not named; the title names the rest.
import { zoneLabel, type WishPreview } from "@pflanzendex/core";
import { numberText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";
import { isolated, quoted } from "./drafts-section.client-text";

const ui = texts(table);

type Text = (value: unknown, d: AiDraftRow) => string;
type Field = readonly [key: string, label: string, text: Text];

const client: Text = (value) => quoted(String(value));
const zone: Text = (_value, d) =>
  d.lightZoneName ? isolated(zoneLabel(d.lightZoneName)) : ui("drafts.lightZone.unknown");
/** `MM-DD` as "15.11.". */
const monthDay: Text = (value) => `${String(value).slice(3)}.${String(value).slice(0, 2)}.`;

/** A value the app names by a word; one without a word here shows as it is, so no value is hidden. */
const worded = (words: Readonly<Record<string, string>>) => (value: unknown) =>
  words[String(value)] ?? String(value);
const difficulty = worded({
  1: ui("drafts.difficulty.easy"),
  2: ui("drafts.difficulty.medium"),
  3: ui("drafts.difficulty.hard"),
});
const growth = worded({
  height: ui("drafts.growth.height"),
  rosette_diameter: ui("drafts.growth.rosetteDiameter"),
  shoot_length: ui("drafts.growth.shootLength"),
  leaf_length: ui("drafts.growth.leafLength"),
});

const WISH: readonly Field[] = [
  ["german", ui("drafts.field.germanName"), client],
  ["targetZoneId", ui("drafts.field.targetZone"), zone],
  ["difficulty", ui("drafts.field.difficulty"), difficulty],
  ["reasoning", ui("drafts.field.reasoning"), client],
  ["imageUrl", ui("drafts.field.imageUrl"), client],
  ["imageSource", ui("drafts.field.imageSource"), client],
  ["license", ui("drafts.field.license"), client],
];

/** The labels are those of the proposal form (US-BES-10); `ai` does not import `catalog` (ADR 0003). */
const SPECIES: readonly Field[] = [
  ["englishName", ui("drafts.field.englishName"), client],
  ["synonyms", ui("drafts.field.synonyms"), (v) => [v].flat().map(String).map(quoted).join(", ")],
  ["familyGerman", ui("drafts.field.familyGerman"), client],
  ["familyLatin", ui("drafts.field.familyLatin"), client],
  ["difficulty", ui("drafts.field.difficulty"), difficulty],
  [
    "standardLevel",
    ui("drafts.field.standardLevel"),
    (v) => ui("drafts.field.level", { n: String(v) }),
  ],
  [
    "lightDemandLux",
    ui("drafts.field.lightDemandLux"),
    (v) => ui("drafts.field.lux", { value: numberText(Number(v)) }),
  ],
  [
    "softLeaf",
    ui("drafts.field.softLeaf"),
    (v) => ui(v === true ? "drafts.field.yes" : "drafts.field.no"),
  ],
  ["dormancyFrom", ui("drafts.field.dormancyFrom"), monthDay],
  ["dormancyUntil", ui("drafts.field.dormancyUntil"), monthDay],
  ["growthMeasure", ui("drafts.field.growthMeasure"), growth],
  ["etiolationSigns", ui("drafts.field.etiolationSigns"), client],
  ["successCriteria", ui("drafts.field.successCriteria"), client],
  ["locationHint", ui("drafts.field.locationHint"), client],
  ["wateringHint", ui("drafts.field.wateringHint"), client],
  ["substrate", ui("drafts.field.substrate"), client],
  ["pruning", ui("drafts.field.pruning"), client],
  ["growthHacks", ui("drafts.field.growthHacks"), client],
  ["botanicalStory", ui("drafts.field.botanicalStory"), client],
  ["source", ui("drafts.field.source"), client],
];

/** An empty text or list counts as left out, as the operation reads it. */
const given = (value: unknown) =>
  (value ?? null) !== null &&
  !(typeof value === "string" && value.trim() === "") &&
  !isEmpty(value);
const isEmpty = (value: unknown) => Array.isArray(value) && value.length === 0;

const linesOf = (fields: readonly Field[]) => (d: AiDraftRow) => {
  const content = (d.content ?? {}) as Readonly<Record<string, unknown>>;
  return fields
    .filter(([key]) => given(content[key]))
    .map(([key, label, text]) => ui("drafts.field.line", { label, value: text(content[key], d) }));
};

export const wishLines = linesOf(WISH);
export const speciesLines = linesOf(SPECIES);

/**
 * What adopting a Discover draft writes (issue 3450), under the same labels as a drafted wish. The values are the app's
 * own, so they stand without quotation marks, each in its own direction, and every field is named, an unknown one too
 * (P-08).
 */
export const previewLines = (values: WishPreview): readonly string[] => {
  const shown: Readonly<Record<string, string | null>> = {
    german: values.german,
    targetZoneId: values.zoneName && zoneLabel(values.zoneName),
    difficulty: values.difficulty === null ? null : difficulty(values.difficulty),
    reasoning: values.reasoning,
    imageUrl: values.imageUrl,
    imageSource: values.imageSource,
    license: values.license,
  };
  return WISH.map(([key, label]) => {
    const value = shown[key] ? isolated(shown[key]) : ui("drafts.value.unknown");
    return ui("drafts.field.line", { label, value });
  });
};
