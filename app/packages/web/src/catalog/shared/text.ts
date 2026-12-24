import {
  DECISION_STATUS_REJECTED,
  PROPOSAL_STATUS_PROPOSAL,
  type Species,
  type SpeciesValues,
  type GrowthMeasure,
} from "@pflanzendex/core";
import { UNKNOWN } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { DIFFICULTY } from "./difficulty/difficulty";
import table from "./shared.de.json";

export { DIFFICULTY, UNKNOWN };

const numberFormat = new Intl.NumberFormat("de-DE");
const ui = texts(table);

export const GROWTH: Record<GrowthMeasure, string> = {
  height: ui("growth.height"),
  rosette_diameter: ui("growth.rosetteDiameter"),
  shoot_length: ui("growth.shootLength"),
  leaf_length: ui("growth.leafLength"),
};
export const STATUS: Record<Species["reviewStatus"], string> = {
  proposal: ui("status.proposal"),
  ai_unreviewed: ui("status.aiUnreviewed"),
  curated: ui("status.curated"),
  reviewed: ui("status.reviewed"),
  rejected: ui("status.rejected"),
  merged: ui("status.merged"),
};

export const lux = (n: number | null) =>
  n === null ? UNKNOWN : `${numberFormat.format(n)}\u00a0Lux`;
/** Difficulty and default level may be unknown (P-08, #1003): never a guessed "Leicht" or "Zone 2". */
export const difficultyText = (d: number | null) =>
  d === null ? UNKNOWN : (DIFFICULTY[d] ?? UNKNOWN);
export const levelText = (l: number | null) => (l === null ? UNKNOWN : ui("level.zone", { n: l }));
/** The growth measure may be unknown (P-08, #1005): never a guessed "Höhe". */
export const growthText = (m: GrowthMeasure | null) => (m === null ? UNKNOWN : GROWTH[m]);

/** `MM-DD` as "15.11.". */
const tag = (monthTag: string) => `${monthTag.slice(3)}.${monthTag.slice(0, 2)}.`;

export function dormancyPhase(species: SpeciesValues): string {
  return species.dormancyFrom && species.dormancyUntil
    ? `${tag(species.dormancyFrom)} bis ${tag(species.dormancyUntil)}`
    : UNKNOWN;
}

/** Short hint for lists: only own proposals and marked species need a badge. */
export function badge(species: Species): string {
  if (
    species.reviewStatus === PROPOSAL_STATUS_PROPOSAL ||
    species.reviewStatus === DECISION_STATUS_REJECTED
  )
    return ui("badge.private", { status: STATUS[species.reviewStatus] });
  return STATUS[species.reviewStatus];
}

/** The labels of the species fields by key (US-QS-32): typed, so a lookup by an unknown key does not compile. */
export const FIELDS = {
  latinName: ui("field.latinName"),
  germanName: ui("field.germanName"),
  englishName: ui("field.englishName"),
  synonyms: ui("field.synonyms"),
  familyGerman: ui("field.familyGerman"),
  familyLatin: ui("field.familyLatin"),
  difficulty: ui("field.difficulty"),
  standardLevel: ui("field.standardLevel"),
  lightDemandLux: ui("field.lightDemandLux"),
  dormancyFrom: ui("field.dormancyFrom"),
  dormancyUntil: ui("field.dormancyUntil"),
  growthMeasure: ui("field.growthMeasure"),
  etiolationSigns: ui("field.etiolationSigns"),
  successCriteria: ui("field.successCriteria"),
} as const satisfies Record<string, string>;
