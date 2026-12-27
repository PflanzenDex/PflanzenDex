import type { MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Button } from "@/shared/ui/button";
import { useLayerLeave } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  PLANT_SUBPAGE_PARAM,
  PLANT_TAB_PARAM,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "../measure-page.de.json";

const t = texts(table);

/** The value of `?page=` that opens the page "Verlauf" of a plant (`HISTORY_PAGE` of the collection module, US-QS-32). */
const HISTORY_PAGE = "verlauf";

/**
 * The plain link "Verlauf ansehen" of the measure sheet (US-QS-32, F-0204, SG-COPY-03): the one way from "Messen" to the history
 * of the plant. The history is read on the page "Verlauf" of the plant (`?page=verlauf`: the growth line, the curve and the
 * readings), never in a second view inside this sheet (SG-SHEET-01, SG-NAV-04). The link replaces the sheet's entry and names the
 * page it leaves as the page below (`pushedFrom`), so the chevron and Back of the history page return to the plant page, not to a
 * form that is gone (SG-NAV-05); from any other page the chevron replaces the history page by the plant's. The tab of the plant
 * page stays in the address, as the openers of the plant page keep it. With typed input the link asks "Eingabe verwerfen?"
 * before it drops it (SG-FORM-06, issue 2838).
 */
export function HistoryLink({ specimenId }: { specimenId: string }) {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams();
  const tab = new URLSearchParams(search).get(PLANT_TAB_PARAM);
  if (tab !== null) params.set(PLANT_TAB_PARAM, tab);
  params.set(PLANT_SUBPAGE_PARAM, HISTORY_PAGE);
  const to = plantAddress(specimenId, `?${params}`);
  const state = pushedFrom(pathname);
  const navigate = useNavigate();
  const leave = useLayerLeave();
  const follow = (event: MouseEvent) => {
    // A press that opens another tab or window leaves this one as it is.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    leave(() => void navigate(to, { replace: true, state }));
  };
  // The 44 px target reaches 12 px beyond the words on both sides (`-mx-3`), so the words line up with the fact line (SG-TOUCH-01).
  return (
    <Button asChild variant="link" size="sm" className="-mx-3">
      <Link to={to} replace state={state} onClick={follow}>
        {t("history")}
      </Link>
    </Button>
  );
}
