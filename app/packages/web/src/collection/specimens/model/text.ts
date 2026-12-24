import { zoneLabel } from "@pflanzendex/core";
import type { SpecimenCard, ZoneSource } from "@pflanzendex/core";
import type { ApiError } from "../../../shared/data";
import { UNKNOWN } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./model.de.json";

const ui = texts(table);

export { UNKNOWN, dateText, valueText } from "@/shared/lib/format";

export interface NameConflict {
  name: string;
  existing: { id: string; name: string }[];
}

/**
 * For `specimen.name_taken` and `specimen.marker_required` the server also supplies the name and the existing
 * specimens of the species.
 */
export function nameConflict(error: ApiError): NameConflict | null {
  if (error.code !== "specimen.name_taken" && error.code !== "specimen.marker_required")
    return null;
  const data = error.data as unknown as Partial<NameConflict> | undefined;
  return { name: data?.name ?? "", existing: data?.existing ?? [] };
}

/** Where the effective zone comes from (FR-LIC-02, #592): the same rule as the distribution. */
export const ZONE_SOURCE_TEXT: Record<ZoneSource, string> = {
  specimen: ui("zoneSource.specimen"),
  location: ui("zoneSource.location"),
  profile: ui("zoneSource.profile"),
  species: ui("zoneSource.species"),
  cutting: ui("zoneSource.cutting"),
};
export const zoneText = (card: SpecimenCard): string =>
  card.lightZone && card.lightZoneSource
    ? `${zoneLabel(card.lightZone)} (${ZONE_SOURCE_TEXT[card.lightZoneSource]})`
    : UNKNOWN;
