import { zoneLabel, type ZoneStock } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../wishlist.de.json";

const t = texts(table);

const plants = (n: number) =>
  n === 1 ? t("wish.zonePlants.one") : t("wish.zonePlants.other", { n });

/** The zones of a zone menu, each with its stock (US-WUN-01): the form of a wish and its page name them alike. */
export function zoneOptions(zones: readonly ZoneStock[]) {
  return zones.map((z) => (
    <option key={z.zoneId} value={z.zoneId}>
      {zoneLabel(z.name)} — {plants(z.count)}
    </option>
  ));
}
