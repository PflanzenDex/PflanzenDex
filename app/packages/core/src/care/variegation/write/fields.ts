import {
  appError,
  choiceField,
  failed,
  ok,
  type ErrorDetail,
  type Result,
  type Schema,
} from "../../../kernel";
import { VARIEGATION_EVENT_TYPES, VARIEGATION_LIMITS } from "../types";

export const typeField = choiceField("type", VARIEGATION_EVENT_TYPES);

/** The keeper confirmed this change in the app (US-VAR-07): only `true` passes. */
export const confirmedField = (value: unknown) =>
  value === true ? true : ({ field: "confirmed", code: "input.invalid" } satisfies ErrorDetail);

/** A note is missing or non-blank text of at most 500 characters after trimming (code points, not bytes). */
function noteOf(value: unknown): Result<string | null> {
  if (value === undefined || value === null) return ok(null);
  const text = typeof value === "string" ? value.trim() : "";
  const length = [...text].length;
  if (length >= VARIEGATION_LIMITS.note.min && length <= VARIEGATION_LIMITS.note.max)
    return ok(text);
  return failed(
    appError("variegation.note_invalid", {
      details: [{ field: "note", code: "variegation.note_invalid" }],
    }),
  );
}

/** The fields of `base` and the optional leaf note, which answers with a code of its own. */
export const withNote =
  <T>(base: Schema<T>): Schema<T & { readonly note: string | null }> =>
  (input) => {
    const fields = base(input);
    if (!fields.ok) return fields;
    const note = noteOf((input as Record<string, unknown>)["note"]);
    return note.ok ? ok({ ...fields.value, note: note.value }) : note;
  };

export const futureDate = failed(
  appError("variegation.date_in_future", {
    details: [{ field: "date", code: "variegation.date_in_future" }],
  }),
);
