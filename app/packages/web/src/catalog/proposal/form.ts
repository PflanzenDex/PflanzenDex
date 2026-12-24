import type { Species, SpeciesValues } from "@pflanzendex/core";
import { groupNumber } from "@/shared/lib/text-rules/typed-number";
import type { ApiError } from "../../shared/data";
import type { ProposalFields } from "../shared/schemas";

/** For `species.duplicate` the server also supplies the existing species. */
export function duplicate(error: ApiError): Species | null {
  if (error.code !== "species.duplicate") return null;
  const data = error.data as unknown as { existing?: Species } | undefined;
  return data?.existing ?? null;
}

const text = (value: string | number | null): string => (value === null ? "" : String(value));

/**
 * The values of a rejected proposal as the fields of the form (US-BES-10): the form that proposes the species again starts
 * with what was rejected, so the keeper changes what the reason names and nothing else. An unknown value is an empty field
 * (P-08); the numbers are text like the form holds them, synonyms one per line, and the soft-leaf answer "yes" or "no".
 */
export function proposalFieldsOf(species: SpeciesValues): ProposalFields {
  return {
    latinName: species.latinName,
    difficulty: text(species.difficulty),
    standardLevel: text(species.standardLevel),
    lightDemandLux: groupNumber(text(species.lightDemandLux)),
    softLeaf: species.softLeaf === null ? "" : species.softLeaf ? "yes" : "no",
    growthMeasure: text(species.growthMeasure),
    etiolationSigns: text(species.etiolationSigns),
    successCriteria: text(species.successCriteria),
    germanName: text(species.germanName),
    englishName: text(species.englishName),
    familyGerman: text(species.familyGerman),
    familyLatin: text(species.familyLatin),
    locationHint: text(species.locationHint),
    wateringHint: text(species.wateringHint),
    substrate: text(species.substrate),
    pruning: text(species.pruning),
    growthHacks: text(species.growthHacks),
    source: text(species.source),
    dormancyFrom: text(species.dormancyFrom),
    dormancyUntil: text(species.dormancyUntil),
    synonyms: species.synonyms.join("\n"),
    botanicalStory: text(species.botanicalStory),
  };
}
