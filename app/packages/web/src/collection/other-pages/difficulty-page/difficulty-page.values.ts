/** The comparison values as cells, pure helpers without rendering: `null` = unknown (P-08, US-BES-05, US-QS-24). */
import type { DifficultyRow } from "@pflanzendex/core";
import { zoneLabel } from "@pflanzendex/core";
import type { Fact } from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { DIFFICULTY } from "@/catalog";
import { keepTogether } from "@/shared/lib/format";
import { plurals } from "@/shared/lib/text-rules/texts";
import { germanNameOf } from "@/shared/species-name/species-name";
import { familyOf } from "@/shared/species-name/species-name.lines";
import table from "./difficulty-page.de.json";

const plural = plurals(table);

/** The fold of the comparison values that are missing: "1 Vergleichswert fehlt" (not the profile's "Angaben", US-QS-32). */
export const missingValuesText = (count: number): string => plural.counted("missing", count);

/** Unknown difficulty is `null` (P-08), never "Leicht"; the fold shows it (US-QS-24). */
const level = (d: number | null): string | null => (d === null ? null : (DIFFICULTY[d] ?? null));
const OWN = " (dein Pflegeprofil)";

/** The zone; my care-profile zone says where it comes from (US-BES-09, #306). */
const zoneText = (r: DifficultyRow): string | null =>
  r.zone ? `${zoneLabel(r.zone.name)}${r.zoneSource === "profile" ? OWN : ""}` : null;

/** My watering intervals from the care profile, else the catalog hint (US-BES-09, #306). */
function wateringText(r: DifficultyRow): string | null {
  const own = r.ownWatering;
  if (!own) return r.wateringHint;
  const parts = [
    own.growthDays === null ? null : keepTogether(`alle ${own.growthDays} Tage`),
    own.dormancyDays === null ? null : keepTogether(`in der Ruhe alle ${own.dormancyDays} Tage`),
  ].filter((p): p is string => p !== null);
  return `${parts.join(", ")}${OWN}`;
}

/** The values of one species in the order of the comparison; `null` = unknown, folded in the layer (US-QS-24). */
const FACTS: { header: string; value: (r: DifficultyRow) => string | null }[] = [
  { header: "Lateinischer Name", value: (r) => r.botanicalName },
  { header: "Lichtzone", value: zoneText },
  { header: "Gießregel", value: wateringText },
  { header: "Substrat", value: (r) => r.substrate },
  { header: "Schnitt", value: (r) => r.pruning },
  { header: "Erfolgskriterien", value: (r) => r.successCriteria },
  { header: "Schwierigkeit", value: (r) => level(r.difficulty) },
];

/** All values of one species for the layer; labels are unique (the header of each column). */
export const factsOf = (r: DifficultyRow): Fact[] =>
  FACTS.map((c) => ({ label: c.header, value: c.value(r) }));

/**
 * The visible text of an entry in its order: the title, then the meta line, as the row shows them (US-QS-32, SG-TYPE-08): the German
 * name, then the botanical name and the family; without a German name the botanical name, then the family. The label of the
 * entry holds all of it (WCAG 2.5.3). The difficulty and the light zone are on the page of the species, not on the row (P-08).
 */
export function entryText(r: DifficultyRow): string {
  const german = germanNameOf(r.botanicalName, r.speciesName);
  const meta = [german === null ? null : r.botanicalName, familyOf(r.familyGerman, r.familyLatin)];
  return [german ?? r.botanicalName, meta.filter(Boolean).join(" · ")].filter(Boolean).join(" ");
}
