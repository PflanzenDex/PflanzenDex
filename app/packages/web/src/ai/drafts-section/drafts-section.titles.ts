// The title of a draft in the inbox (US-KI-09, US-KI-14): the write's label, then the name, the plant or the day it names.
import { MARKER_WRITE, WATERING_WRITE } from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";

const ui = texts(table);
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
};
const DECISION_TEXT: Record<string, string> = {
  yes: ui("drafts.decision.yes"),
  no: ui("drafts.decision.no"),
};
const QUALITY_TEXT: Record<string, string> = {
  healthy: ui("drafts.quality.healthy"),
  etiolated: ui("drafts.quality.etiolated"),
};

/** A marker draft names the plant and the new marker, or says that the marker is removed (US-KI-09, issue 3208). */
const markerTitle = (d: AiDraftRow) => {
  const { marker } = (d.content ?? {}) as { marker?: unknown };
  const next = typeof marker === "string" ? marker.trim() : "";
  const plant = d.plantName ?? ui("drafts.marker.unknownPlant");
  return next
    ? `${TYPE_TEXT[d.type]}: ${ui("drafts.marker.set", { marker: next, plant })}`
    : ui("drafts.marker.removed", { plant });
};

/** A watering draft names the day it logs: the day the AI client sent it (US-KI-14). An open draft from before has none. */
const wateringTitle = (d: AiDraftRow) => {
  const { date } = (d.content ?? {}) as { date?: unknown };
  return typeof date === "string" && date ? `${WATERING_LABEL}: ${dateText(date)}` : WATERING_LABEL;
};

export const title = (d: AiDraftRow) => {
  if (d.type === MARKER_WRITE) return markerTitle(d);
  if (d.type === WATERING_WRITE) return wateringTitle(d);
  const content = d.content as {
    name?: unknown;
    latinName?: unknown;
    quality?: unknown;
    species?: unknown;
    decision?: unknown;
  } | null;
  const decided = content?.species
    ? `${String(content.species)} (${DECISION_TEXT[String(content.decision)] ?? ""})`
    : undefined;
  const label =
    content?.name ?? content?.latinName ?? decided ?? QUALITY_TEXT[String(content?.quality)];
  const name = typeof label === "string" ? label : "";
  return `${TYPE_TEXT[d.type] ?? d.type}${name ? `: ${name}` : ""}`;
};
