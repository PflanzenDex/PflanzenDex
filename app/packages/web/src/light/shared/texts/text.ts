import type {
  Derivation,
  ApiError,
  LightLocation,
  LightZone,
  ZoneUser,
} from "../light-api/light-api";
import { LOCATION_KIND_INDOOR, zoneLabel } from "@pflanzendex/core";

const numberFormat = new Intl.NumberFormat("de-DE");

export const lux = (n: number) => `${numberFormat.format(n)}\u00a0Lux`;
export const kindText = (a: LightLocation["kind"]) =>
  a === LOCATION_KIND_INDOOR ? "innen" : "außen";

/** The zone of a location as it reads in a line joined by " · " (US-QS-32): "Zone 1 (Stecklingslicht) · innen". */
export const zoneName = (zones: readonly LightZone[], id: string | null): string | null =>
  id === null
    ? null
    : (() => {
        const n = zones.find((z) => z.id === id)?.name;
        return n === undefined ? null : zoneLabel(n, { inLine: true });
      })();

const FIELDS: Record<string, string> = {
  name: "Name",
  luxCeiling: "Lux-Obergrenze",
  ppfd: "PPFD",
  sortOrder: "Reihenfolge",
  species: "Art",
  lightZoneId: "Lichtzone",
  lightDemandLux: "Lichtbedarf",
  standardLevel: "Standard-Lichtzone",
};
const ZONE_USER_KIND: Record<ZoneUser["kind"], string> = {
  location: "Standort",
  specimen: "Pflanze",
  species: "Art",
  care_profile: "Pflegeprofil der Art",
  wish: "Wunsch",
  equipment: "Lampe",
};

/** What kind of entry uses a zone or a location, in the words of the UI: "Standort", "Pflanze", "Lampe". */
export const userKind = (n: ZoneUser) => ZONE_USER_KIND[n.kind];

export const userText = (n: ZoneUser) => `${userKind(n)}: ${n.name}`;

/** Fields the server complained about, in the words of the UI. */
export function fieldNames(f: ApiError): string[] {
  return (f.details ?? []).map((d) => FIELDS[d.field] ?? d.field);
}

const REASON: Record<string, string> = {
  standard:
    "Die Art bleibt bei ihrer Standard-Lichtzone: die nächste Zone wäre mehr Licht als sie braucht (mehr Licht bringt Stress).",
  promoted:
    "Der Lichtbedarf erreicht mindestens 80 % der Lux-Obergrenze der Zone darunter und liegt nicht mehr als 30 % unter der Obergrenze dieser Zone.",
  need_to_low_for_higher_zone:
    "Die nächste Zone wäre mehr Licht als die Art braucht (mehr Licht bringt Stress). Sie bleibt hier.",
  soft_leaf:
    "Weichblättrige C3-Pflanzen werden nicht automatisch in eine stärkere Zone eingestuft. Sie bleibt bei der Standard-Lichtzone.",
  top_zone: "Das ist die höchste Zone deines Kontos.",
  no_need:
    "Lichtbedarf eintragen: Für diese Art ist kein Lichtbedarf bekannt, deshalb bleibt die Zone unbekannt. Trage ihn im Katalog ein, dann wird die Zone abgeleitet.",
  no_adult_zone:
    "Du hast keine Zone für erwachsene Pflanzen. Lege eine zweite Lichtzone an (die erste ist Stecklingslicht).",
};

export const derivationText = (a: Derivation): { title: string; reason: string } => ({
  title: a.kind === "zone" ? `Lichtzone: ${zoneLabel(a.zone.name)}` : "Lichtzone: unbekannt",
  reason: REASON[a.reason] ?? "",
});
