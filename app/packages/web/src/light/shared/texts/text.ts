import type {
  Derivation,
  ApiError,
  LightLocation,
  LightZone,
  ZoneUser,
} from "../light-api/light-api";
import { LOCATION_KIND_INDOOR, zoneLabel } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../light.de.json";

const ui = texts(table);
type Key = keyof typeof table;

const numberFormat = new Intl.NumberFormat("de-DE");

export const lux = (n: number) => `${numberFormat.format(n)}\u00a0Lux`;
export const kindText = (a: LightLocation["kind"]) =>
  a === LOCATION_KIND_INDOOR ? ui("text.indoor") : ui("text.outdoor");

/** The zone of a location as it reads in a line joined by " · " (US-QS-32): "Zone 1 (Stecklingslicht) · innen". */
export const zoneName = (zones: readonly LightZone[], id: string | null): string | null =>
  id === null
    ? null
    : (() => {
        const n = zones.find((z) => z.id === id)?.name;
        return n === undefined ? null : zoneLabel(n, { inLine: true });
      })();

const FIELDS: Record<string, Key> = {
  name: "field.name",
  luxCeiling: "field.luxCeiling",
  ppfd: "field.ppfd",
  sortOrder: "field.sortOrder",
  species: "field.species",
  lightZoneId: "field.lightZoneId",
  lightDemandLux: "field.lightDemandLux",
  standardLevel: "field.standardLevel",
};
const ZONE_USER_KIND: Record<ZoneUser["kind"], Key> = {
  location: "user.location",
  specimen: "user.specimen",
  species: "user.species",
  care_profile: "user.careProfile",
  wish: "user.wish",
  equipment: "user.equipment",
};

/** What kind of entry uses a zone or a location, in the words of the UI: "Standort", "Pflanze", "Lampe". */
export const userKind = (n: ZoneUser) => ui(ZONE_USER_KIND[n.kind]);

export const userText = (n: ZoneUser) => ui("user.line", { kind: userKind(n), name: n.name });

/** Fields the server complained about, in the words of the UI. */
export function fieldNames(f: ApiError): string[] {
  return (f.details ?? []).map((d) => {
    const key = FIELDS[d.field];
    return key === undefined ? d.field : ui(key);
  });
}

const REASON: Record<string, Key> = {
  standard: "why.standard",
  promoted: "why.promoted",
  need_to_low_for_higher_zone: "why.higher",
  soft_leaf: "why.softLeaf",
  top_zone: "why.topZone",
  no_need: "why.noNeed",
  no_adult_zone: "why.noAdult",
};

export const derivationText = (a: Derivation): { title: string; reason: string } => {
  const why = REASON[a.reason];
  return {
    title:
      a.kind === "zone"
        ? ui("derivation.zone", { name: zoneLabel(a.zone.name) })
        : ui("derivation.unknown"),
    reason: why === undefined ? "" : ui(why),
  };
};
