import { zoneLabel } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../plant-layers/plant-layers.de.json";
import placeTable from "./location-groups.de.json";

const t = texts(table);
const ui = texts(placeTable);

/** A no-break space joins the number and its unit (SG-TYPE-07); the table holds it. */
const count = (n: number) => (n === 1 ? ui("count.one") : ui("count.other", { count: n }));

/**
 * The line under the name of a location: its zone and the number of plants (FR-BES-23: the full count of the server). The name
 * of the place is the heading itself (issue 1913, F-0123). The zone is the one of the location, not of its first plant
 * (US-QS-32). It reads "Lichtzone unbekannt" when it is `null`, as on the plant row (owner answer Q08, P-08); `undefined`
 * leaves the zone part out (the plants without a place have none). The zone is one part of a line joined by " · ", so the
 * cutting light reads with brackets (US-QS-32).
 */
export function groupFacts(zone: string | null | undefined, n: number): string {
  const zoneText =
    zone === undefined
      ? []
      : [zone === null ? t("zoneUnknown") : zoneLabel(zone, { inLine: true })];
  return [...zoneText, count(n)].join(" · ");
}

/** The place name of a group; the plants without a known place form "Standort unbekannt" (P-08, P-10). */
export const UNKNOWN_PLACE = ui("unknownPlace");

/** A location of the server's summary with its number of plants (US-QS-14). */
export interface LocationCount {
  readonly locationId: string;
  readonly location: string | null;
  /** The name of the light zone of the location, `null` while it has none (P-08). */
  readonly lightZone: string | null;
  readonly count: number;
}

/**
 * The choices of the grouping by location (US-QS-14, US-QS-19): the known places alphabetically, then a place whose name
 * is unknown, and the plants without a place last as "Standort unbekannt". Keys are location IDs, `unplaced` for the last.
 */
export function locationChoices(groups: readonly LocationCount[], unplaced: number) {
  const named = groups
    .map((g) => ({
      key: g.locationId,
      label: g.location ?? UNKNOWN_PLACE,
      count: g.count,
      zone: g.lightZone as string | null | undefined,
      name: g.location,
    }))
    .sort((a, b) => (a.name ?? "\uffff").localeCompare(b.name ?? "\uffff", "de"));
  return [
    ...named.map(({ key, label, count, zone }) => ({ key, label, count, zone })),
    ...(unplaced > 0
      ? [{ key: UNPLACED_KEY, label: UNKNOWN_PLACE, count: unplaced, zone: undefined }]
      : []),
  ];
}

/** The key of the plants without a location in the grouping by location (the server filter is `location=none`). */
export const UNPLACED_KEY = "unplaced";
