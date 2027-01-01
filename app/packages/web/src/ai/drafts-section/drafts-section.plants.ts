// The values a draft sets on a plant (US-KI-09, US-KI-14, issue 3407): the keeper adopts all of them with one tap (KI-R3),
// so the title names each one after the plant. A name that is not in the account reads as unknown (P-04, P-08).
import {
  CATCH_DATE_WRITE,
  CREATE_WRITE,
  MEASUREMENT_WRITE,
  REPOT_WRITE,
  SPECIMEN_LOCATION_WRITE,
  SPECIMEN_STATUS_CUTTING,
  SPECIMEN_ZONE_WRITE,
  zoneLabel,
} from "@pflanzendex/core";
import { dateText, valueText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";
import { isolated, isolatedName, unquoted } from "./drafts-section.client-text";
import { zoneText } from "./drafts-section.places";

const ui = texts(table);

const QUALITY_TEXT: Record<string, string> = {
  healthy: ui("drafts.quality.healthy"),
  etiolated: ui("drafts.quality.etiolated"),
  conspicuous: ui("drafts.quality.conspicuous"),
};
/** A judged quality; one without a text here shows as it is, so no value is hidden. */
const qualityText = (quality: unknown) => QUALITY_TEXT[String(quality)] ?? String(quality);

/** The photo assessment names the measurement it judges, `null` = not in the account (P-04, issue 3410). */
const assessed = (c: PlantContent, { measurement: m }: AiDraftRow): Values => [
  m
    ? ui("drafts.assessed.measurement", { value: valueText(m.value), date: dateText(m.date) })
    : ui("drafts.assessed.unknown"),
  Boolean(c.quality) && qualityText(c.quality),
];

interface PlantContent {
  readonly marker?: unknown;
  readonly status?: unknown;
  readonly catchDate?: unknown;
  readonly locationId?: unknown;
  readonly lightZoneId?: unknown;
  readonly potId?: unknown;
  readonly date?: unknown;
  readonly timeZone?: unknown;
  readonly value?: unknown;
  readonly quality?: unknown;
}
type Values = readonly (string | false)[];

const day = (value: unknown) => typeof value === "string" && value !== "" && dateText(value);
const locationName = (d: AiDraftRow) => isolatedName(d.locationName, ui("drafts.location.unknown"));

/** `null` or nothing takes the own light zone away; the one of the location applies again (US-LIC-02). */
const ownZone = (c: PlantContent, d: AiDraftRow) => {
  if ((c.lightZoneId ?? null) === null) return ui("drafts.plant.zoneNone");
  return d.lightZoneName ? isolated(zoneLabel(d.lightZoneName)) : ui("drafts.lightZone.unknown");
};

/** A repot without a pot takes the plant out of the one it sits in; without a day the pot stays as it is (US-BES-19). */
const potText = (c: PlantContent, d: AiDraftRow) => {
  if (c.potId) return isolatedName(d.potName, ui("drafts.plant.potUnknown"));
  return Boolean(c.date ?? c.timeZone) && ui("drafts.plant.potNone");
};

const newPlant = (c: PlantContent, d: AiDraftRow): Values => {
  const catchDate = day(c.catchDate);
  return [
    typeof c.marker === "string" && ui("drafts.plant.marker", { marker: unquoted(c.marker) }),
    c.status === SPECIMEN_STATUS_CUTTING && ui("drafts.plant.cutting"),
    catchDate && ui("drafts.plant.catchDate", { date: catchDate }),
    Boolean(c.locationId) &&
      (d.locationName
        ? ui("drafts.plant.location", { name: isolated(d.locationName) })
        : ui("drafts.location.unknown")),
    Boolean(c.lightZoneId) && zoneText(d),
  ];
};

/** A measurement without a quality is recorded as healthy (US-WAC-02), so the title says that too. */
const measurement = (c: PlantContent): Values => [
  typeof c.value === "number" && valueText(c.value),
  qualityText(c.quality ?? "healthy"),
  day(c.date),
];

const VALUES: Readonly<Record<string, (c: PlantContent, d: AiDraftRow) => Values>> = {
  [CREATE_WRITE]: newPlant,
  [CATCH_DATE_WRITE]: (c) => [day(c.catchDate)],
  [SPECIMEN_LOCATION_WRITE]: (_c, d) => [locationName(d)],
  [SPECIMEN_ZONE_WRITE]: (c, d) => [ownZone(c, d)],
  [REPOT_WRITE]: (c, d) => [day(c.date), potText(c, d)],
  [MEASUREMENT_WRITE]: measurement,
  photo_assessment: assessed,
};

/** The name of the plant or species a draft is about, followed by every value the draft sets. */
export function withPlantValues(name: string, d: AiDraftRow): string {
  const values = VALUES[d.type]?.((d.content ?? {}) as PlantContent, d) ?? [];
  return [name, ...values.filter((v) => v !== false)].join(", ");
}
