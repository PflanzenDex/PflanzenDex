import { useLocation, useNavigate } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { inAppBelow } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "./plant-page.de.json";

const t = texts(table);

/**
 * The chevron of a sub-page of a plant (the notes, the observations): "Zurück zu <Name>", the same step as system Back
 * (SG-HEAD-04, SG-NAV-05). When the app pushed the sub-page it goes one entry back; for a direct link or a reload with no entry
 * of the app below, it replaces the sub-page by the plant's page, so it never leaves the app.
 */
export function useSubpageBack(card: Pick<SpecimenCard, "id" | "name">) {
  const navigate = useNavigate();
  const { state } = useLocation();
  return {
    label: t("back.plant", { name: card.name }),
    onBack: () => {
      if (inAppBelow(state)) void navigate(-1);
      else void navigate(plantAddress(card.id), { replace: true });
    },
  };
}
