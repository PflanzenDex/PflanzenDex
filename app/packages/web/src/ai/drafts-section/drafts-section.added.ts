// What adopting a draft adds to its own values (US-KI-09, KI-R3, issue 3410): the operation takes the day from the moment the
// keeper adopts it and the location from the care profile. A decided draft announces nothing.
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";
import { isolated } from "./drafts-section.client-text";
import { previewLines } from "./drafts-section.fields";

const ui = texts(table);

interface AddedContent {
  readonly catchDate?: unknown;
  readonly date?: unknown;
  readonly timeZone?: unknown;
  readonly decision?: unknown;
}
type Lines = (c: AddedContent, d: AiDraftRow) => readonly string[];

const addedLocation = ({ addedLocationName: name }: AiDraftRow) => {
  if (name === undefined) return [];
  return [
    name
      ? ui("drafts.added.location", { name: isolated(name) })
      : ui("drafts.added.locationUnknown"),
  ];
};
const newPlant: Lines = (c, d) => [
  ...(c.catchDate ? [] : [ui("drafts.added.catchDate")]),
  ...addedLocation(d),
];

/** Without a time zone there is no local day, so the repot is recorded without one (NFR-08, P-08). */
const repot: Lines = (c) => {
  if (c.date) return [];
  return [ui(c.timeZone ? "drafts.added.day" : "drafts.added.dayUnknown")];
};

const whileOpen = (lines: Lines) => (d: AiDraftRow) =>
  d.status === "open" ? lines((d.content ?? {}) as AddedContent, d) : [];

export const addedToPlant = whileOpen(newPlant);
export const addedToRepot = whileOpen(repot);

/**
 * What adopting a Yes or a No of Discover does (US-ENT-04, issue 3450). The server derives it with the functions of the
 * operation and sends it for an open draft only.
 */
export const addedToDecision = ({ content, decisionPreview: preview }: AiDraftRow) => {
  if (!preview) return [];
  if (preview.outcome === "already_wished") return [ui("drafts.added.wished")];
  if (preview.outcome === "not_suggested") return [ui("drafts.added.notSuggested")];
  const yes = (content as AddedContent).decision === "yes";
  return [
    ui(yes ? "drafts.added.wish" : "drafts.added.discarded"),
    ...previewLines(preview.values),
  ];
};
