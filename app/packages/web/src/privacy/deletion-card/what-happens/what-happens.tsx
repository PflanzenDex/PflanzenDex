import { texts } from "@/shared/lib/text-rules/texts";
import table from "../deletion-card.de.json";

const t = texts(table);

/** The word the keeper types to confirm (US-ACC-04: deleting needs a confirmation). */
export const CONFIRM_WORD = "LÖSCHEN";

/** What goes and what stays, named before the keeper confirms (US-ACC-04). It sits in the layer of the deletion (US-QS-15). */
export function WhatHappens() {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="m-0 font-semibold">{t("what.goes")}</p>
      <ul className="m-0 list-disc pl-5">
        <li>{t("what.goes.data")}</li>
        <li>{t("what.goes.photos")}</li>
        <li>{t("what.goes.profile")}</li>
        <li>{t("what.goes.friends")}</li>
      </ul>
      <p className="m-0 font-semibold">{t("what.stays")}</p>
      <ul className="m-0 list-disc pl-5">
        <li>{t("what.stays.swaps")}</li>
        <li>{t("what.stays.species")}</li>
        <li>{t("what.stays.login")}</li>
      </ul>
      <p className="m-0">{t("what.wait")}</p>
    </div>
  );
}
