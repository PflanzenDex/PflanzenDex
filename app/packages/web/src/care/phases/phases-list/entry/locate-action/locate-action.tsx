import type { PhasesRow } from "@pflanzendex/core";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  PLANT_LOCATION_TAB,
  PLANT_TAB_PARAM,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { leaveShownPage } from "@/shared/platform/routing/leave-gate/leave-gate";
import table from "../../phases-list.de.json";

const ui = texts(table);

/**
 * The Standort tab on the plant's own page, replaced like the tab choice of the page (`usePlantTab`), so Back still leaves
 * the plant in one step (US-QS-32, issue 2150). The address stays on this plant, so nothing asks by itself, while the shown
 * tab and its forms go: the step waits for the question of the page when a form holds typed input (SG-FORM-06, issue 3467).
 */
function useShowLocationTab(): () => void {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  return () => {
    const next = new URLSearchParams(params);
    next.set(PLANT_TAB_PARAM, PLANT_LOCATION_TAB[PLANT_TAB_PARAM]);
    leaveShownPage(() => setParams(next, { replace: true, state: location.state }));
  };
}

/**
 * "Standort setzen" of a plant without a location (US-QS-32, issue 2150), in the hint line under the row beside the chip
 * "Kein Standort". It opens the plant's own location choice (its page on the Standort tab, FR-PHA-03). With `opens` false the row
 * already shows the plant, so the click only switches that page to its Standort tab.
 */
export function LocateAction(props: {
  row: PhasesRow;
  opens: boolean;
  /** The order of the list the row stands in, for the page it opens (US-QS-34). */
  order?: readonly string[] | undefined;
}) {
  const navigate = useNavigate();
  const showLocation = useShowLocationTab();
  return (
    <Button
      type="button"
      variant="secondary"
      className="shrink-0 px-3"
      aria-label={ui("locateLabel", { name: props.row.name })}
      onClick={() =>
        props.opens
          ? void navigate(
              plantAddress(
                props.row.specimenId,
                `?${PLANT_TAB_PARAM}=${PLANT_LOCATION_TAB[PLANT_TAB_PARAM]}`,
              ),
              props.order ? { state: walkState(props.order, pushedState()) } : {},
            )
          : showLocation()
      }
    >
      {ui("locate")}
    </Button>
  );
}
