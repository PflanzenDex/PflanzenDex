// The title of a draft in the inbox (US-KI-09, US-KI-14): the write's label, then the name and every value it sets; what is
// too long for a title stands under it (`details`).
import { LIGHT_WRITES, LOCATION_DEFAULT, MARKER_WRITE, WATERING_WRITE } from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import { namedSpecies, writtenName } from "@/shared/species-name/species-name";
import type { AiDraftRow } from "../api/connections-api";
import { careText } from "./drafts-section.care";
import {
  cleanRow,
  clientMarks,
  isolatedName,
  quoted,
  unquoted,
} from "./drafts-section.client-text";
import { KIND_TEXT, placeTitle } from "./drafts-section.places";
import { withPlantValues } from "./drafts-section.plants";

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
  plan_treatment: ui("drafts.type.planTreatment"),
  complete_treatment: ui("drafts.type.completeTreatment"),
  confirm_care_phase_move: ui("drafts.type.confirmCarePhaseMove"),
  attach_measurement_photo: ui("drafts.type.attachMeasurementPhoto"),
  correct_measurement: ui("drafts.type.correctMeasurement"),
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
const plantText = (d: AiDraftRow) => isolatedName(d.plantName, ui("drafts.plant.unknown"));

/** A marker draft names the plant and the new marker, or says that the marker is removed (US-KI-09, issue 3208). */
const markerTitle = (d: AiDraftRow) => {
  const { marker } = (d.content ?? {}) as { marker?: unknown };
  const next = typeof marker === "string" ? marker.trim() : "";
  const plant = plantText(d);
  return next
    ? `${TYPE_TEXT[d.type]}: ${ui("drafts.marker.set", { marker: unquoted(next), plant })}`
    : ui("drafts.marker.removed", { plant });
};

/** The plants of a watering, a treatment plan or a move: the first one by name and, if there are more, how many others (US-KI-14). */
const plantsText = (d: AiDraftRow) => {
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
  const what = `${WATERING_LABEL}: ${plantsText(d)}`;
  return typeof date === "string" && date ? `${what}, ${dateText(date)}` : what;
};

/** A drafted new plant has no name of its own: the title names its species, or that it is unknown (US-KI-14). */
const newPlantTitle = (d: AiDraftRow) =>
  `${TYPE_TEXT[d.type]}: ${withPlantValues(isolatedName(d.speciesName, ui("drafts.species.unknown")), d)}`;

/** A change names its plant or plants and then every value the draft sets (US-KI-09, issue 3407). */
const changeTitle = (d: AiDraftRow) =>
  `${TYPE_TEXT[d.type] ?? d.type}: ${careText(plantsText(d), d) ?? withPlantValues(plantText(d), d)}`;

const textOf = (value: unknown) => (typeof value === "string" ? value : "");

const markedOf = (value: unknown) => clientMarks(textOf(value));

/** The species a draft proposes or decides, only from the fields its type writes; a proposed one by its German name too. */
const contentSpecies = (d: AiDraftRow) => {
  const c = (d.content ?? {}) as { latinName?: unknown; germanName?: unknown; species?: unknown };
  if (d.type === "species")
    return namedSpecies(markedOf(c.latinName), markedOf(c.germanName) || null);
  return d.type === "discover_decision" ? namedSpecies(markedOf(c.species), null) : undefined;
};

const speciesOfTitle = (d: AiDraftRow) =>
  d.speciesName === undefined ? contentSpecies(d) : namedSpecies(d.speciesLatinName, d.speciesName);

/** The species a title names, so the scientific name in it stands in italics (SG-TYPE-06, issue 2175). */
export const titleSpecies = (d: AiDraftRow) => speciesOfTitle(cleanRow(d));

interface ContentFields {
  readonly name?: unknown;
  readonly decision?: unknown;
}

/** A species of the content as a species is named: "German (scientific)" (SG-TYPE-08), as text of the client. */
const speciesText = (d: AiDraftRow) => {
  const species = contentSpecies(d);
  return species ? quoted(writtenName(species)) : "";
};

/**
 * What the title names by type: only fields that adopting writes, so a further field of the content never shows in place
 * of the real value (KI-R3, issue 3407).
 */
const CONTENT_TEXT: Readonly<Record<string, (c: ContentFields, d: AiDraftRow) => string>> = {
  wish: (c) => (textOf(c.name) ? quoted(textOf(c.name)) : ""),
  species: (_c, d) => speciesText(d),
  discover_decision: (c, d) => `${speciesText(d)} (${DECISION_TEXT[String(c.decision)] ?? ""})`,
};

/** Any other draft names what its type writes: the wish, the species or the decision. */
const contentTitle = (d: AiDraftRow) => {
  const name = CONTENT_TEXT[d.type]?.((d.content ?? {}) as ContentFields, d) ?? "";
  return `${TYPE_TEXT[d.type] ?? d.type}${name ? `: ${name}` : ""}`;
};

const titleText = (d: AiDraftRow) => {
  if (d.type === MARKER_WRITE) return markerTitle(d);
  if (d.type === WATERING_WRITE) return wateringTitle(d);
  // Core `aiDrafts` sets `speciesName` for a drafted new plant only, and `plantName` for a change of a plant only.
  if (d.speciesName !== undefined) return newPlantTitle(d);
  if (d.plantName !== undefined) return changeTitle(d);
  if (PLACE_WRITES.has(d.type)) return placeTitle(TYPE_TEXT[d.type] ?? d.type, d);
  return contentTitle(d);
};

/** Without characters that hide or turn text, also in names the account stored before (`cleanRow`). */
export const title = (d: AiDraftRow) => titleText(cleanRow(d));
