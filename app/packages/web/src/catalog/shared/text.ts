import {
  DECISION_STATUS_REJECTED,
  PROPOSAL_STATUS_PROPOSAL,
  type Species,
  type GrowthMeasure,
} from "@pflanzendex/core";
import { UNKNOWN } from "@/shared/lib/format";
import { DIFFICULTY } from "./difficulty";

export { DIFFICULTY, UNKNOWN };

const numberFormat = new Intl.NumberFormat("de-DE");

export const orUnknown = (value: string | null) => value ?? UNKNOWN;

export const GROWTH: Record<GrowthMeasure, string> = {
  height: "Höhe",
  rosette_diameter: "Rosettendurchmesser",
  shoot_length: "Trieblänge",
};
export const STATUS: Record<Species["reviewStatus"], string> = {
  proposal: "Vorschlag",
  ai_unreviewed: "KI-erstellt, ungeprüft",
  curated: "Kuratiert",
  reviewed: "Geprüft",
  rejected: "Zurückgewiesen",
  merged: "Zusammengeführt",
};

export const lux = (n: number | null) =>
  n === null ? UNKNOWN : `${numberFormat.format(n)}\u00a0Lux`;
/** Difficulty and default level may be unknown (P-08, #1003): never a guessed "Leicht" or "Zone 2". */
export const difficultyText = (d: number | null) =>
  d === null ? UNKNOWN : (DIFFICULTY[d] ?? UNKNOWN);
export const levelText = (l: number | null) => (l === null ? UNKNOWN : `Zone ${l}`);
/** The growth measure may be unknown (P-08, #1005): never a guessed "Höhe". */
export const growthText = (m: GrowthMeasure | null) => (m === null ? UNKNOWN : GROWTH[m]);

/** `MM-DD` as "15.11.". */
const tag = (monthTag: string) => `${monthTag.slice(3)}.${monthTag.slice(0, 2)}.`;

export function dormancyPhase(species: Species): string {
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
    return `${STATUS[species.reviewStatus]}, nur für dich sichtbar`;
  return STATUS[species.reviewStatus];
}

/** The labels of the species fields by key (US-QS-32): typed, so a lookup by an unknown key does not compile. */
export const FIELDS = {
  latinName: "Lateinischer Name",
  germanName: "Deutscher Name",
  englishName: "Englischer Name",
  synonyms: "Synonyme",
  familyGerman: "Familie (deutsch)",
  familyLatin: "Familie (lateinisch)",
  difficulty: "Schwierigkeit",
  standardLevel: "Standard-Lichtzone",
  lightDemandLux: "Lichtbedarf",
  dormancyFrom: "Ruhephase von",
  dormancyUntil: "Ruhephase bis",
  growthMeasure: "Wachstumsmaß",
  etiolationSigns: "Vergeilungsanzeichen",
  successCriteria: "Erfolgskriterien",
} as const satisfies Record<string, string>;
