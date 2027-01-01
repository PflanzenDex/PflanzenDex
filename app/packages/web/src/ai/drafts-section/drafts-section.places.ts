// The title of a drafted location or light zone (US-KI-15): it names the entry and then every value the draft sets, because
// the keeper adopts all of them with one tap (KI-R3). A value the draft leaves out keeps what it is and is not named.
import { LOCATION_CHANGE_WRITE, zoneLabel, zoneNameAfterZone } from "@pflanzendex/core";
import { numberText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";
import { isolated, isolatedName, quoted, unquoted } from "./drafts-section.client-text";

const ui = texts(table);

export const KIND_TEXT: Record<string, string> = {
  indoor: ui("drafts.place.indoor"),
  outdoor: ui("drafts.place.outdoor"),
};
const amount = (value: unknown) => (typeof value === "number" ? numberText(value) : String(value));

/** The light zone a location gets, by the name the app gives it; not in the account = unknown (P-04, P-08). */
export const zoneText = (d: AiDraftRow) =>
  d.lightZoneName
    ? ui("drafts.place.zone", { zone: isolated(zoneNameAfterZone(d.lightZoneName)) })
    : ui("drafts.lightZone.unknown");

/** The light a zone gives: its lux ceiling and its PPFD. */
const LIGHT_TEXT = {
  luxCeiling: (value: unknown) => ui("drafts.place.lux", { value: amount(value) }),
  ppfd: (value: unknown) =>
    value === null
      ? ui("drafts.place.ppfdNone")
      : ui("drafts.place.ppfd", { value: amount(value) }),
};
export const lightText = (zone: { readonly luxCeiling: number; readonly ppfd: number | null }) =>
  [LIGHT_TEXT.luxCeiling(zone.luxCeiling), LIGHT_TEXT.ppfd(zone.ppfd)].join(", ");

/** How each value of a draft reads. */
const VALUE_TEXT: Record<string, (value: unknown, d: AiDraftRow) => string | null> = {
  kind: (value) => KIND_TEXT[String(value)] ?? String(value),
  lightZoneId: (value, d) => (value === null ? ui("drafts.place.zoneNone") : zoneText(d)),
  ...LIGHT_TEXT,
  // No value is no change: the operation keeps the stored mark, and a new zone has none (US-LIC-06).
  daylight: (value) =>
    value === null ? null : ui(value ? "drafts.place.daylight" : "drafts.place.daylightNone"),
};

/** The changed entry as the app names it; `null` = not in the account (P-04, P-08). */
const changedPlace = (d: AiDraftRow) => {
  if (d.type === LOCATION_CHANGE_WRITE)
    return isolatedName(d.placeName, ui("drafts.location.unknown"));
  return d.placeName ? isolated(zoneLabel(d.placeName)) : ui("drafts.lightZone.unknown");
};

/** A new entry by its own name; a changed one by its current name and, when it differs, the new one. */
const nameTexts = (d: AiDraftRow, name: unknown) => {
  const given = typeof name === "string" ? name : null;
  if (d.placeName === undefined) return given === null ? [] : [quoted(given)];
  const renamed = given !== null && given !== d.placeName;
  return [
    changedPlace(d),
    ...(renamed ? [ui("drafts.place.newName", { name: unquoted(given) })] : []),
  ];
};

export function placeTitle(label: string, d: AiDraftRow): string {
  const content = (d.content ?? {}) as Record<string, unknown>;
  const values = Object.entries(VALUE_TEXT).map(([field, text]) =>
    content[field] === undefined ? null : text(content[field], d),
  );
  const parts = [...nameTexts(d, content["name"]), ...values.filter((v) => v !== null)];
  return parts.length > 0 ? `${label}: ${parts.join(", ")}` : label;
}
