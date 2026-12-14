import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../social.de.json";

const tx = texts(table);

/**
 * What a friend sees of a shared plant, by field (US-SOZ-04, P-05, F-0256): the one list that the help, the question of the bulk
 * action, the sharing hint and the line on a friend's collection tell. Each field has its own message key `shared.field.<id>`;
 * `SHARED_FIELDS` is the whitelist of core (`SharedSpecimen`) in words, and a contract test compares both (QG-D2), so the text
 * never promises more or less than the account lets leave.
 */
export const SHARED_FIELDS = ["species", "name", "caughtAt", "cutting", "repotted"] as const;
export type SharedField = (typeof SHARED_FIELDS)[number];

/** What a friend never sees of a plant (US-SOZ-04): the second list of the help. */
export const NEVER_SHARED = [
  "location",
  "measurements",
  "treatments",
  "markers",
  "prices",
] as const;

const fieldText = (field: SharedField): string => tx(`shared.field.${field}`);

/** The names of the fields a friend sees, one per row of a list. */
export const sharedFieldNames = (): string[] => SHARED_FIELDS.map(fieldText);

/** The names of the fields a friend never sees, one per row of a list. */
export const neverSharedNames = (): string[] => NEVER_SHARED.map((id) => tx(`shared.never.${id}`));

/** The same fields as one phrase for a sentence: "Art, Name, Fangdatum, Steckling (ja oder nein) und Eintopfdatum". */
export function sharedFieldsText(): string {
  const names = sharedFieldNames();
  const last = names.pop() ?? "";
  return `${names.join(", ")} ${tx("shared.and")} ${last}`;
}
