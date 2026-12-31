import {
  booleanField,
  choiceField,
  idField,
  integerField,
  orNull,
  shape,
  textField,
} from "../kernel";
import { LIMITS, LOCATION_KINDS } from "./types";

const zoneFields = {
  name: textField("name", LIMITS.name),
  luxCeiling: integerField("luxCeiling", LIMITS.luxCeiling),
  ppfd: orNull(integerField("ppfd", LIMITS.ppfd)),
  sortOrder: orNull(integerField("sortOrder", LIMITS.sortOrder)),
  /** "Tageslicht reicht" (US-LIC-06): no value means "not given", so the create says no and the update keeps the stored mark. */
  daylight: orNull(booleanField("daylight")),
};
export const zoneSchema = shape(zoneFields);
export const zoneUpdateSchema = shape({ id: idField("id"), ...zoneFields });
export const zoneIdSchema = shape({ id: idField("id") });

const locationFields = {
  name: textField("name", LIMITS.name),
  lightZoneId: orNull(idField("lightZoneId")),
  kind: choiceField("kind", LOCATION_KINDS),
};
export const locationSchema = shape(locationFields);
export const locationUpdateSchema = shape({ id: idField("id"), ...locationFields });
export const locationIdSchema = shape({ id: idField("id") });
export const noInputSchema = shape({});

/** The values an update writes: all of them, or only the ones named in `written` (issue 3406). */
export const writtenValues = <T extends object>(
  values: T,
  written: ReadonlySet<string> | undefined,
): Partial<T> =>
  written
    ? (Object.fromEntries(Object.entries(values).filter(([k]) => written.has(k))) as Partial<T>)
    : values;
