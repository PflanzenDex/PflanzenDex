import { dateText } from "@/shared/lib/format";
import { currentTimeZone, todayLocal } from "../../../shared/data";

/**
 * The end of validity of an invitation as the keeper's local calendar date, not the date in UTC (NFR-08): "13.10.2026"
 * (SG-FMT-01). The server sends an instant; the date is the one of the profile's time zone.
 */
export const validUntil = (expiresAt: string): string => dateText(todayLocal(new Date(expiresAt)));

/** The same date in the long form for the message to a friend: "13. Oktober 2026". */
export const validUntilLong = (expiresAt: string): string =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: currentTimeZone(),
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(expiresAt));
