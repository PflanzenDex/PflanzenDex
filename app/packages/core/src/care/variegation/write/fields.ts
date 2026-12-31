import { appError, choiceField, failed, ok, type ErrorDetail, type Schema } from "../../../kernel";
import { optionalNote } from "../../shared/note";
import { VARIEGATION_EVENT_TYPES, VARIEGATION_LIMITS } from "../types";

export const typeField = choiceField("type", VARIEGATION_EVENT_TYPES);

/** The keeper confirmed this change in the app (US-VAR-07): only `true` passes. */
export const confirmedField = (value: unknown) =>
  value === true ? true : ({ field: "confirmed", code: "input.invalid" } satisfies ErrorDetail);

/** The fields of `base` and the optional note of the event, which answers with a code of its own. */
export const withNote =
  <T>(base: Schema<T>): Schema<T & { readonly note: string | null }> =>
  (input) => {
    const fields = base(input);
    if (!fields.ok) return fields;
    const note = optionalNote(
      (input as Record<string, unknown>)["note"],
      VARIEGATION_LIMITS.note,
      "variegation.note_invalid",
    );
    return note.ok ? ok({ ...fields.value, note: note.value }) : note;
  };

export const futureDate = failed(
  appError("variegation.date_in_future", {
    details: [{ field: "date", code: "variegation.date_in_future" }],
  }),
);
