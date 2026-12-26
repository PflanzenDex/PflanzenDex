import { deviceTimeZone } from "../../../shared/data";
import { texts } from "../../../shared/lib/text-rules/texts";
import table from "../../views/views.de.json";

const ui = texts(table);

/**
 * The time zone of a row (F-0315, SG-STATE-06, owner answers Q08 and Q23): the saved zone; while none is saved the device's
 * zone, named as the device's ("Zeitzone vom Gerät", the profile form prefills it); "Zeitzone unbekannt" only when the device
 * gives none. Never a bare "unbekannt".
 */
export function timeZoneValue(saved: string | null | undefined): string {
  if (saved) return saved;
  const device: string | undefined = deviceTimeZone();
  return device ? ui("row.zoneFromDevice") : ui("row.zoneUnknown");
}
