import type { ReactNode } from "react";
import type { CareProfileEntry, EffectiveProfile, LightLocation } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../plant-care-tab.de.json";

const t = texts(table);

/** One value of the care profile that applies to the plant, with where it comes from (issue 1968, owner answer Q-128). */
export type ProfileFact = { label: string; value: ReactNode; source: string | undefined };

type Layer = { own: unknown; source: "specimen" | "profile" | "catalog" | "unknown" };

/** The words of the source: the catalog says nothing about a value of the keeper, an own value is named as such (P-08). */
export function sourceOf(layer: Layer): string | undefined {
  if (layer.source === "unknown") return undefined;
  return layer.own !== null ? t("fact.sourceOwn") : t("fact.sourceCatalog");
}

export const catalogSource = (): string => t("fact.sourceCatalog");
export const ownSource = (): string => t("fact.sourceOwn");
/** A value nobody knows reads "unbekannt" and has no source (P-08). */
export const unknownFact = (label: string): ProfileFact => ({
  label,
  value: t("fact.unknown"),
  source: undefined,
});

/** The day of a `MM-DD` text as the keeper reads it, "1. Nov" (no year: a dormancy period comes back every year). */
function monthDayText(day: string): string {
  const [month = "1", date = "1"] = day.split("-");
  const text = new Intl.DateTimeFormat("de-DE", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2000, Number(month) - 1, Number(date))));
  return text.replace(/\.$/u, "");
}

const daysText = (days: number): string =>
  days === 1 ? t("fact.dayOne", { count: days }) : t("fact.dayOther", { count: days });

/**
 * The target locations name the own choice or say that the catalog applies; the catalog knows no place, so an unset target is
 * no value of its own (P-08). The names of the locations come from the account's own list.
 */
function placeFact(
  label: string,
  layer: CareProfileEntry["profile"]["growthLocation"],
  locations: readonly LightLocation[],
): ProfileFact {
  // No own target: the catalog applies. An own target whose location is not in the list (it could not be read, or is gone)
  // is the keeper's own and stays so: it is never told as the catalog's (P-08, P-10).
  if (layer.own === null)
    return { label, value: t("fact.catalogApplies"), source: t("fact.sourceCatalog") };
  const name = locations.find((l) => l.id === layer.own)?.name;
  if (name === undefined) return { label, value: t("fact.sourceOwn"), source: undefined };
  return { label, value: name, source: t("fact.sourceOwn") };
}

/** A value that applies to the plant: its text and source, or "unbekannt" without a source (P-08). */
function valueFact<T>(
  label: string,
  layer: { effective: T | null; own: unknown; source: Layer["source"] },
  text: (value: T) => string,
): ProfileFact {
  if (layer.effective === null) return unknownFact(label);
  return { label, value: text(layer.effective), source: sourceOf(layer) };
}

/** The dormancy period that applies with its source, or "unbekannt". */
export const dormancyFact = (profile: EffectiveProfile): ProfileFact =>
  valueFact(t("fact.dormancy"), profile.dormancy, (d) =>
    t("fact.period", { from: monthDayText(d.from), until: monthDayText(d.until) }),
  );

/** How many rows `profileFacts` fills, so the skeleton of a section holds their room before the profile arrives (DS-52). */
export const PROFILE_FACT_COUNT = 5;

/**
 * The values of the care profile that apply to a plant of the species, as fact rows (issue 1968, Q-128): the target places of
 * both phases, the dormancy period and the watering interval of each phase. Each has its source, "Katalog" or "Eigene
 * Angabe"; what nobody knows reads "unbekannt" and has none (P-08, P-10). The keeper changes them in the profile.
 */
export function profileFacts(
  entry: Pick<CareProfileEntry, "profile">,
  locations: readonly LightLocation[],
): ProfileFact[] {
  const p = entry.profile;
  return [
    placeFact(t("fact.growthPlace"), p.growthLocation, locations),
    placeFact(t("fact.dormancyPlace"), p.dormancyLocation, locations),
    dormancyFact(p),
    valueFact(t("fact.wateringGrowth"), p.wateringGrowthDays, daysText),
    valueFact(t("fact.wateringDormancy"), p.wateringDormancyDays, daysText),
  ];
}
