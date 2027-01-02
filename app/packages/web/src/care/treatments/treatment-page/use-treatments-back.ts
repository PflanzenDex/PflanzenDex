import { texts } from "@/shared/lib/text-rules/texts";
import { TODAY_SECTION, todayAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { usePlaceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "./treatment-page.de.json";

const ui = texts(table);

/** The way back to "Behandlungen": one step back after a tap on a row, the list itself for a direct link (SG-NAV-05). */
export const useTreatmentsBack = () =>
  usePlaceBack(ui("back"), todayAddress(TODAY_SECTION.treatments));

export type TreatmentsBack = ReturnType<typeof useTreatmentsBack>;
