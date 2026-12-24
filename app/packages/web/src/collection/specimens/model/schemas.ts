import { z } from "zod";
import type { Sibling } from "../../markers/marker/marker-rule";
import { requiredDate, dateValue } from "@/shared/ui/input.date-schema";

/** Fast client feedback in German (DS-47, DS-49); the server operation validates again (P-03). */
export const MARKER_MISSING =
  "Gib ein Kennzeichen an, damit du die Töpfe dieser Art unterscheiden kannst.";
export const MARKERS_MISSING = "Vergib zuerst alle fehlenden Kennzeichen, bevor du sicherst.";

/** The create form (US-BES-02, US-BES-03, US-BES-04, FR-BES-04): all fields hold text, an empty text means unknown. */
export const createSchema = (rule: { required: boolean; missing: readonly Sibling[] }) =>
  z
    .object({
      marker: z.string(),
      /** The markers of existing specimens that still have none, by specimen id (from the 3rd specimen on). */
      answers: z.record(z.string(), z.string()),
      cutting: z.boolean(),
      locationId: z.string(),
      /** Own light zone of the specimen (US-LIC-02); empty = derived from location and species. */
      lightZoneId: z.string(),
      catchDate: dateValue(),
    })
    .superRefine((f, ctx) => {
      if (rule.required && f.marker.trim() === "")
        ctx.addIssue({ code: "custom", path: ["marker"], message: MARKER_MISSING });
      for (const s of rule.missing)
        if ((f.answers[s.id] ?? "").trim() === "")
          ctx.addIssue({ code: "custom", path: ["answers", s.id], message: MARKERS_MISSING });
    });
export type CreateFields = z.infer<ReturnType<typeof createSchema>>;

/**
 * The form to give a specimen a marker, change it or empty it (US-BES-03). `emptied` is the refusal of an empty field, `null`
 * where an empty field saves "no marker".
 */
export const markerSchema = (emptied: string | null) =>
  z.object({
    marker: z
      .string()
      .trim()
      .refine((v) => v !== "" || emptied === null, { message: emptied ?? "" }),
  });
export type MarkerFields = z.infer<ReturnType<typeof markerSchema>>;

export const CATCH_DATE_MISSING = "Gib ein Fangdatum an: heute oder ein früheres Datum.";

/** The form to correct the catch date of a specimen (US-BES-11); the server checks the date again (P-03). */
export const catchDateSchema = z.object({
  catchDate: requiredDate(CATCH_DATE_MISSING),
});
export type CatchDateFields = z.infer<typeof catchDateSchema>;

export const REPOT_DATE_MISSING = "Gib ein Datum an: heute oder ein früheres Datum.";

/**
 * The form to pot a cutting (US-BES-04) or repot a plant (US-BES-19); the server checks the date again (P-03). `potId` is
 * empty for "Kein erfasster Topf" and for a cutting.
 */
export const repotSchema = z.object({
  date: requiredDate(REPOT_DATE_MISSING),
  potId: z.string(),
});
export type RepotFields = z.infer<typeof repotSchema>;

/**
 * The form of the private notes (US-BES-18): the text as typed. An empty text clears the notes; the server trims it
 * and checks the length again (P-03).
 */
export const notesSchema = z.object({ notes: z.string() });
export type NotesFields = z.infer<typeof notesSchema>;

/** What the fields of the care profile hold; an empty text means "no deviation" (US-BES-09). */
export const careProfileSchema = z.object({
  growthLocationId: z.string(),
  dormancyLocationId: z.string(),
  lightZoneId: z.string(),
  fromMonth: z.string(),
  fromDay: z.string(),
  untilMonth: z.string(),
  untilDay: z.string(),
  wateringGrowthDays: z.string(),
  wateringDormancyDays: z.string(),
  ownHints: z.string(),
});
export type CareProfileFields = z.infer<typeof careProfileSchema>;
