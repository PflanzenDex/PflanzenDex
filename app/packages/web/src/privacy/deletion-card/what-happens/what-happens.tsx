import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../deletion-card.de.json";

const t = texts(table);

/** What goes and what stays, named once, behind "Mehr erfahren" in the alert of the deletion (US-ACC-04, Q14). */
export function WhatHappens() {
  return (
    <Stack dense>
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
      <p className="m-0">{t("what.final")}</p>
    </Stack>
  );
}
