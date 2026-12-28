// The title of a draft in the inbox (US-KI-09, US-KI-14): the write's label, then the name and every value it sets; what is
// too long for a title stands under it (`details`).
import { LIGHT_WRITES, LOCATION_DEFAULT, MARKER_WRITE, WATERING_WRITE } from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { namedSpecies, writtenName } from "@/shared/species-name/species-name";
import type { AiDraftRow } from "../api/connections-api";
import { KIND_TEXT, placeTitle } from "./drafts-section.places";
import { qualityText, withPlantValues } from "./drafts-section.plants";

const ui = texts(table);
const NEW_LOCATION = ui("drafts.type.createLocation");
const WATERING_LABEL = ui("drafts.type.recordWatering");

const TYPE_TEXT: Record<string, string> = {
  wish: ui("drafts.type.wish"),
  species: ui("drafts.type.species"),
  photo_assessment: ui("drafts.type.photoAssessment"),
  discover_decision: ui("drafts.type.discoverDecision"),
  // The writes of a client that may only create drafts (US-KI-14): one label per write tool.
  create_specimen: ui("drafts.type.createSpecimen"),
  set_specimen_marker: ui("drafts.type.setSpecimenMarker"),
  correct_catch_date: ui("drafts.type.correctCatchDate"),
  set_specimen_location: ui("drafts.type.setSpecimenLocation"),
  set_specimen_light_zone: ui("drafts.type.setSpecimenLightZone"),
  repot_specimen: ui("drafts.type.repotSpecimen"),
  restore_specimen: ui("drafts.type.restoreSpecimen"),
  record_measurement: ui("drafts.type.recordMeasurement"),
  record_watering: WATERING_LABEL,
  // The locations and light zones (US-KI-15); the default location is named by its one name.
  create_location: NEW_LOCATION,
  update_location: ui("drafts.type.updateLocation"),
  create_light_zone: ui("drafts.type.createLightZone"),
  update_light_zone: ui("drafts.type.updateLightZone"),
  apply_default_light_zones: ui("drafts.type.applyDefaultLightZones"),
  apply_default_locations: `${NEW_LOCATION}: ${LOCATION_DEFAULT.name}, ${KIND_TEXT[LOCATION_DEFAULT.kind]}`,
};
const PLACE_WRITES: ReadonlySet<string> = new Set(LIGHT_WRITES);
const DECISION_TEXT: Record<string, string> = {
  yes: ui("drafts.decision.yes"),
  no: ui("drafts.decision.no"),
};

/** The plant a draft changes, as the API names it; `null` = not in the account (P-04, P-08). */
const plantText = (d: AiDraftRow) => d.plantName ?? ui("drafts.plant.unknown");

/** A marker draft names the plant and the new marker, or says that the marker is removed (US-KI-09, issue 3208). */
const markerTitle = (d: AiDraftRow) => {
  const { marker } = (d.content ?? {}) as { marker?: unknown };
  const next = typeof marker === "string" ? marker.trim() : "";
  const plant = plantText(d);
  return next
    ? `${TYPE_TEXT[d.type]}: ${ui("drafts.marker.set", { marker: next, plant })}`
    : ui("drafts.marker.removed", { plant });
};

/** The plants of a watering: the first one by name and, if there are more, how many others (US-KI-14). */
const wateredText = (d: AiDraftRow) => {
  const { specimenIds } = (d.content ?? {}) as { specimenIds?: unknown };
  const others = Array.isArray(specimenIds) ? new Set(specimenIds).size - 1 : 0;
  const plant = plantText(d);
  return others > 0 ? ui("drafts.watering.more", { plant, count: others }) : plant;
};

/**
 * A watering draft names its plants and the day it logs: the day the AI client sent it (US-KI-14). An open draft from
 * before has no day.
 */
const wateringTitle = (d: AiDraftRow) => {
  const { date } = (d.content ?? {}) as { date?: unknown };
  const what = `${WATERING_LABEL}: ${wateredText(d)}`;
  return typeof date === "string" && date ? `${what}, ${dateText(date)}` : what;
};

/** A drafted new plant has no name of its own: the title names its species, or that it is unknown (US-KI-14). */
const newPlantTitle = (d: AiDraftRow) =>
  `${TYPE_TEXT[d.type]}: ${withPlantValues(d.speciesName ?? ui("drafts.species.unknown"), d)}`;

/** A change of one plant names the plant and then every value the draft sets (US-KI-09, issue 3407). */
const changeTitle = (d: AiDraftRow) =>
  `${TYPE_TEXT[d.type] ?? d.type}: ${withPlantValues(plantText(d), d)}`;

/** The species the content of a draft names by its scientific name; a proposed species by its German name too. */
const contentSpecies = (d: AiDraftRow) => {
  const c = (d.content ?? {}) as { latinName?: unknown; germanName?: unknown; species?: unknown };
  const latin = c.latinName ?? c.species;
  const german = d.type === "species" && typeof c.germanName === "string" ? c.germanName : null;
  return typeof latin === "string" ? namedSpecies(latin, german) : undefined;
};

/** The species a title names, so the scientific name in it stands in italics (SG-TYPE-06, issue 2175). */
export const titleSpecies = (d: AiDraftRow) =>
  d.speciesName === undefined ? contentSpecies(d) : namedSpecies(d.speciesLatinName, d.speciesName);

interface NamedContent {
  readonly name?: unknown;
  readonly latinName?: unknown;
  readonly species?: unknown;
  readonly decision?: unknown;
  readonly quality?: unknown;
}

/** The decided species with the answer (US-ENT-08), or the judged quality of a photo (US-KI-04). */
const judgedText = (content: NamedContent) => {
  if (content.species)
    return `${String(content.species)} (${DECISION_TEXT[String(content.decision)] ?? ""})`;
  return content.quality ? qualityText(content.quality) : undefined;
};

/** Any other draft names what its content names: the entry, the decided species or the judged quality. */
const contentTitle = (d: AiDraftRow) => {
  const content = (d.content ?? {}) as NamedContent;
  // A proposed species is named as a species is: "German (scientific)" (SG-TYPE-08).
  const proposed = d.type === "species" ? contentSpecies(d) : undefined;
  const label = proposed
    ? writtenName(proposed)
    : (content.name ?? content.latinName ?? judgedText(content));
  const name = typeof label === "string" ? label : "";
  return `${TYPE_TEXT[d.type] ?? d.type}${name ? `: ${name}` : ""}`;
};

export const title = (d: AiDraftRow) => {
  if (d.type === MARKER_WRITE) return markerTitle(d);
  if (d.type === WATERING_WRITE) return wateringTitle(d);
  // Core `aiDrafts` sets `speciesName` for a drafted new plant only, and `plantName` for a change of a plant only.
  if (d.speciesName !== undefined) return newPlantTitle(d);
  if (d.plantName !== undefined) return changeTitle(d);
  if (PLACE_WRITES.has(d.type)) return placeTitle(TYPE_TEXT[d.type] ?? d.type, d);
  return contentTitle(d);
};
