import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../social.de.json";

const tx = texts(table);

/**
 * What a friend sees of a shared plant, by field (US-SOZ-04, P-05, F-0256): the one list that the help, the question of the bulk
 * action, the sharing hint and the line on a friend's collection tell. Each field has its own message key `shared.field.<id>`;
 * `SHARED_FIELDS` is the whitelist of core (`SharedSpecimen`) in words, and a contract test compares both (QG-D2), so the text
 * never promises more or less than the account lets leave.
 */
export const SHARED_FIELDS = [
  "species",
  "name",
  "caughtAt",
  "cutting",
  "repotted",
  "variegation",
] as const;
export type SharedField = (typeof SHARED_FIELDS)[number];

/**
 * What a friend sees of the other things the keeper shares, by field (US-QS-32, Q-147, F-0256): one line each on the page "Was
 * Freunde sehen". `equipment` stands for `SharedDevice`; `offers` stands for `ExchangeOffer`, what a friend receives: the
 * species and the name of the plant, kind, mode, wish and note, the health (derived from its treatments: the open or the last
 * one), the rest phase and the photos when shared. A wish tells a friend the species only (`FriendWishes`: the asked names,
 * never the list). Contract tests compare each list with its type of core (QG-D2).
 */
export const SHARED_OTHER = {
  equipment: ["type", "name", "model", "lightLevel", "note"],
  wishes: ["species"],
  offers: ["species", "name", "kind", "mode", "wish", "note", "health", "phase", "photo"],
} as const;
export type SharedKind = keyof typeof SHARED_OTHER;
/** The kinds in the order of their rows: the page "Was Freunde sehen" and the help list one row for each. */
export const SHARED_KINDS = Object.keys(SHARED_OTHER) as SharedKind[];
/** The name of one kind of share, the title of its row. */
export const sharedTitle = (kind: SharedKind): string => tx(`sharing.other.${kind}`);

/** The field names of each kind of share, in the order of its list. */
const NAMES: Record<SharedKind, () => string[]> = {
  equipment: () => SHARED_OTHER.equipment.map((id) => tx(`shared.equipment.${id}`)),
  wishes: () => SHARED_OTHER.wishes.map((id) => tx(`shared.wishes.${id}`)),
  offers: () => SHARED_OTHER.offers.map((id) => tx(`shared.offers.${id}`)),
};

/** The line of one kind of share: "Freunde sehen: Typ, Name, Modell, Lichtstufe der Zone und Notiz." */
export function sharedLine(kind: SharedKind): string {
  const names = NAMES[kind]();
  const last = names.pop() ?? "";
  const phrase = names.length === 0 ? last : `${names.join(", ")} ${tx("shared.and")} ${last}`;
  return tx("shared.line", { fields: phrase });
}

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

/** The line of the plants: "Freunde sehen: Art, Name, Fangdatum, Steckling (ja oder nein) und Eintopfdatum." */
export const plantsLine = (): string => tx("shared.line", { fields: sharedFieldsText() });
