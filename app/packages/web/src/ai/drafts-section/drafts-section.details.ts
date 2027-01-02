// The lines under the title of a draft (US-KI-09, issue 3407): what the keeper adopts with it and what is too long for a
// title, which both buttons repeat as their name: a note, every watered plant, further markers, the default entries, the
// fields of a wish and what only adopting adds (issue 3410).
import {
  CREATE_WRITE,
  LOCATION_DEFAULT_WRITE,
  MEASUREMENT_WRITE,
  MOVE_WRITE,
  PLAN_WRITE,
  REPOT_WRITE,
  WATERING_WRITE,
  ZONE_DEFAULT,
  ZONE_DEFAULT_WRITE,
  zoneLabel,
} from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";
import { addedToDecision, addedToPlant, addedToRepot } from "./drafts-section.added";
import { cleanRow, isolatedName, quoted, unquoted } from "./drafts-section.client-text";
import { speciesLines, wishLines } from "./drafts-section.fields";
import { lightText } from "./drafts-section.places";

const ui = texts(table);

/** Each name in its own direction: the lines put several values side by side (issue 3450). */
const plantNames = (d: AiDraftRow) =>
  (d.plantNames ?? []).map((name) => isolatedName(name, ui("drafts.plant.unknown")));

/** One plant stands in the title already; of several the title names the first one only. */
const watered = (d: AiDraftRow) => {
  const names = plantNames(d);
  return names.length > 1 ? [ui("drafts.detail.plants", { names: names.join(", ") })] : [];
};

/** Where each plant goes, by name: adopting moves all of them (US-PHA-03). A decided move has no targets any more. */
const moved = (d: AiDraftRow) => {
  const { targetNames } = d;
  if (!targetNames) return watered(d);
  return plantNames(d).map((plant, i) =>
    ui("drafts.detail.move", {
      plant,
      location: isolatedName(targetNames[i], ui("drafts.location.unknown")),
    }),
  );
};

/** The markers a new plant brings to existing plants of its species (US-BES-03). */
const markers = (d: AiDraftRow) => {
  const given = (d.content as { markers?: readonly { marker?: unknown }[] } | null)?.markers;
  const set = plantNames(d).map((plant, i) =>
    ui("drafts.marker.set", { marker: unquoted(String(given?.[i]?.marker ?? "")), plant }),
  );
  return set.length > 0 ? [ui("drafts.detail.markers", { markers: set.join(", ") })] : [];
};

const DEFAULT_ZONES = ZONE_DEFAULT.map((zone) =>
  ui("drafts.detail.zone", { zone: zoneLabel(zone.name), values: lightText(zone) }),
);

/** Only the types that write a note show one (issue 3407). */
const noted = (key: "drafts.detail.note" | "drafts.detail.noteReplaces") => (d: AiDraftRow) => {
  const { note } = (d.content ?? {}) as { note?: unknown };
  return typeof note === "string" && note.trim() !== "" ? [ui(key, { note: quoted(note) })] : [];
};

/** Adopting stores that the AI judged the quality, so the keeper reads it before (US-KI-14, KI-R3). */
const measurement = (d: AiDraftRow) => {
  const { qualityJudgedByAi } = (d.content ?? {}) as { qualityJudgedByAi?: unknown };
  return [
    ...(qualityJudgedByAi === true ? [ui("drafts.detail.judged")] : []),
    ...noted("drafts.detail.note")(d),
  ];
};

const LINES: Readonly<Record<string, (d: AiDraftRow) => readonly string[]>> = {
  [WATERING_WRITE]: watered,
  [PLAN_WRITE]: watered,
  [MOVE_WRITE]: moved,
  [MEASUREMENT_WRITE]: measurement,
  // Without a note the measurement keeps the one it has (US-KI-04).
  photo_assessment: noted("drafts.detail.noteReplaces"),
  [CREATE_WRITE]: (d) => [...addedToPlant(d), ...markers(d)],
  [REPOT_WRITE]: addedToRepot,
  discover_decision: addedToDecision,
  wish: wishLines,
  [ZONE_DEFAULT_WRITE]: () => DEFAULT_ZONES,
  [LOCATION_DEFAULT_WRITE]: () => [ui("drafts.detail.defaultLocation")],
};

/** A species profile is too long for lines that both buttons read out: it opens under its own control (issue 3410). */
export const profile = (d: AiDraftRow): readonly string[] =>
  d.type === "species" ? speciesLines(cleanRow(d)) : [];

export const details = (d: AiDraftRow): readonly string[] => LINES[d.type]?.(cleanRow(d)) ?? [];
