import { z } from "zod";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { parseWhole } from "@/shared/lib/text-rules/typed-number";
import type { ApiError } from "../../shared/data";
import table from "./shared.de.json";

const ui = texts(table);
const LUX_MAX = 200000;
const required = (message: string) => z.string().trim().min(1, message);
const optional = z.string().trim();
const monthDay = optional.refine((v) => v === "" || /^\d\d-\d\d$/.test(v), ui("schema.monthDay"));

/**
 * The form "Propose species" (FR-BES-05, DM-BES-01, DS-47): fast feedback per field in German. The server operation
 * validates again (P-03). Empty optional fields stay unknown instead of guessed (P-08).
 */
export const proposalSchema = z
  .object({
    latinName: required(ui("schema.latinName")),
    difficulty: optional,
    standardLevel: optional,
    lightDemandLux: optional.refine(
      (v) => v === "" || (parseWhole(v) >= 1 && parseWhole(v) <= LUX_MAX),
      ui("schema.lightDemand"),
    ),
    softLeaf: z.enum(["", "yes", "no"]),
    growthMeasure: required(ui("schema.growthMeasure")),
    etiolationSigns: required(ui("schema.etiolation")),
    successCriteria: required(ui("schema.successCriteria")),
    germanName: optional,
    englishName: optional,
    familyGerman: optional,
    familyLatin: optional,
    locationHint: optional,
    wateringHint: optional,
    substrate: optional,
    pruning: optional,
    growthHacks: optional,
    source: optional,
    dormancyFrom: monthDay,
    dormancyUntil: monthDay,
    synonyms: optional,
    botanicalStory: optional,
  })
  .superRefine((f, ctx) => {
    const missing = (path: "dormancyFrom" | "dormancyUntil", message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (f.dormancyFrom !== "" && f.dormancyUntil === "")
      missing("dormancyUntil", ui("schema.dormancyEnd"));
    if (f.dormancyFrom === "" && f.dormancyUntil !== "")
      missing("dormancyFrom", ui("schema.dormancyStart"));
  });

export type ProposalFields = z.infer<typeof proposalSchema>;

export const EMPTY_PROPOSAL: ProposalFields = {
  latinName: "",
  difficulty: "",
  standardLevel: "",
  lightDemandLux: "",
  softLeaf: "",
  growthMeasure: "",
  etiolationSigns: "",
  successCriteria: "",
  germanName: "",
  englishName: "",
  familyGerman: "",
  familyLatin: "",
  locationHint: "",
  wateringHint: "",
  substrate: "",
  pruning: "",
  growthHacks: "",
  source: "",
  dormancyFrom: "",
  dormancyUntil: "",
  synonyms: "",
  botanicalStory: "",
};

const NUMBERS = ["difficulty", "standardLevel", "lightDemandLux"];

/**
 * The API input of a checked form: empty fields stay out (unknown), numbers are numbers, synonyms one per line. The
 * soft-leaf answer is always sent: "Ja" or "Nein" as a boolean, an empty answer as null, which is unknown (DM-BES-01, P-08).
 */
export function toProposalInput(f: ProposalFields): Record<string, unknown> {
  const { softLeaf, ...fields } = f;
  const input: Record<string, unknown> = { softLeaf: softLeaf === "" ? null : softLeaf === "yes" };
  for (const [name, raw] of Object.entries(fields)) {
    const text = raw.trim();
    if (text === "") continue;
    if (name === "synonyms")
      input[name] = text
        .split(/\n/)
        .map((z) => z.trim())
        .filter(Boolean);
    else input[name] = NUMBERS.includes(name) ? parseWhole(text) : text;
  }
  return input;
}

/**
 * The fields a refusal points at with the German text of their own error code: the field names in its details, for a
 * duplicate the Latin name. Empty when the refusal names no field of the form (then it stays in the alert, P-10).
 */
export function refusedFields(
  error: Pick<ApiError, "code" | "details">,
): { field: keyof ProposalFields; message: string }[] {
  const named = (error.details ?? []).filter((d) => d.field in EMPTY_PROPOSAL);
  if (named.length > 0)
    return named.map((d) => ({
      field: d.field as keyof ProposalFields,
      message: errorText(d.code),
    }));
  return error.code === "species.duplicate"
    ? [{ field: "latinName", message: errorText(error.code) }]
    : [];
}

/** The catalog search field (DS-47): the text is limited like the server limits it; searching itself never fails. */
export const searchSchema = z.object({
  search: z.string().max(120, ui("schema.search")),
});

export type SearchFields = z.infer<typeof searchSchema>;
