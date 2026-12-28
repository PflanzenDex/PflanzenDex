// The lines under the title of a draft (US-KI-09, issue 3407): what the keeper adopts with it and what is too long for a
// title, which both buttons repeat as their name: a note, every watered plant, further markers, the default entries.
import {
  CREATE_WRITE,
  LOCATION_DEFAULT_WRITE,
  WATERING_WRITE,
  ZONE_DEFAULT,
  ZONE_DEFAULT_WRITE,
  zoneLabel,
} from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";
import { lightText } from "./drafts-section.places";

const ui = texts(table);

const plantNames = (d: AiDraftRow) =>
  (d.plantNames ?? []).map((name) => name ?? ui("drafts.plant.unknown"));

/** One plant stands in the title already; of several the title names the first one only. */
const watered = (d: AiDraftRow) => {
  const names = plantNames(d);
  return names.length > 1 ? [ui("drafts.detail.plants", { names: names.join(", ") })] : [];
};

/** The markers a new plant brings to existing plants of its species (US-BES-03). */
const markers = (d: AiDraftRow) => {
  const given = (d.content as { markers?: readonly { marker?: unknown }[] } | null)?.markers;
  const set = plantNames(d).map((plant, i) =>
    ui("drafts.marker.set", { marker: String(given?.[i]?.marker ?? ""), plant }),
  );
  return set.length > 0 ? [ui("drafts.detail.markers", { markers: set.join(", ") })] : [];
};

const DEFAULT_ZONES = ZONE_DEFAULT.map((zone) =>
  ui("drafts.detail.zone", { zone: zoneLabel(zone.name), values: lightText(zone) }),
);

const LINES: Readonly<Record<string, (d: AiDraftRow) => readonly string[]>> = {
  [WATERING_WRITE]: watered,
  [CREATE_WRITE]: markers,
  [ZONE_DEFAULT_WRITE]: () => DEFAULT_ZONES,
  [LOCATION_DEFAULT_WRITE]: () => [ui("drafts.detail.defaultLocation")],
};

export function details(d: AiDraftRow): readonly string[] {
  const { note } = (d.content ?? {}) as { note?: unknown };
  const noted = typeof note === "string" && note.trim() !== "";
  return [...(LINES[d.type]?.(d) ?? []), ...(noted ? [ui("drafts.detail.note", { note })] : [])];
}
