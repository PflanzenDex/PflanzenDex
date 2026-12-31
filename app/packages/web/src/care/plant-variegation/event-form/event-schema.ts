import {
  localToday,
  VARIEGATION_EVENT_TYPES,
  VARIEGATION_LIMITS,
  type VariegationEventRow,
  type VariegationEventType,
} from "@pflanzendex/core";
import { z } from "zod";
import { texts } from "@/shared/lib/text-rules/texts";
import { requiredDate } from "@/shared/ui/input.date-schema";
import { currentTimeZone } from "../../../shared/data";
import shared from "../../shared/shared.de.json";
import table from "../plant-variegation.de.json";
import type { EventInput } from "../variegation-api";

const t = texts(table);
const s = texts(shared);

/** The select starts at "" ("Bitte wählen"), so the type is checked here (the field holds a string). */
const isType = (value: string): boolean =>
  (VARIEGATION_EVENT_TYPES as readonly string[]).includes(value);

/** Input of an event in the form: fast feedback per field in German; the server validates again (P-03). */
export const eventSchema = z.object({
  type: z.string().refine(isType, t("error.type")),
  date: requiredDate(s("dateMissing")),
  note: z
    .string()
    .refine((text) => [...text.trim()].length <= VARIEGATION_LIMITS.note.max, t("error.note")),
  /** A correction takes the photo off the event. */
  removePhoto: z.boolean(),
});
export type EventFields = z.infer<typeof eventSchema>;

/** A new event starts with today's date and no type chosen; a correction starts with what is logged. */
export const eventDefaults = (row: VariegationEventRow | null): EventFields => ({
  type: row?.type ?? "",
  date: row?.date ?? localToday(new Date(), currentTimeZone()),
  note: row?.note ?? "",
  removePhoto: false,
});

/** The input to send: the fields passed the schema, so the type and the date are valid. */
export function toEventInput(f: EventFields): EventInput {
  const note = f.note.trim();
  return { type: f.type as VariegationEventType, date: f.date, note: note === "" ? null : note };
}
