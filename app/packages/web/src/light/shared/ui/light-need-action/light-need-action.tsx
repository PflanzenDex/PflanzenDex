import { Link, useSearchParams } from "react-router";
import { Button } from "@/shared/ui/button";
import {
  DEFAULT_TAB,
  pushedPageLink,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);
/** The layer of my care profile on the species profile (US-BES-09, the sheet key of `species-page`). */
const CARE_SHEET = "care";
/**
 * The address part that lands the care profile on the field of the light need (F-0131, US-LIC-05): the profile that opens
 * from "Lichtbedarf eintragen" moves the focus to its zone choice, so the field is in view and the keeper can enter at once.
 */
const LANDING_PARAM = "field";
const LANDING_VALUE = "lichtbedarf";

/** Whether the address asks the care profile to land on the field of the light need (`useLightNeedLanding`). */
export function useLightNeedLanding(): boolean {
  const [params] = useSearchParams();
  return params.get(LANDING_PARAM) === LANDING_VALUE;
}

/**
 * The one next step for an unknown light need (US-LIC-01, P-09): "Lichtbedarf eintragen" opens the care profile of the
 * species at the zone choice. Every view that derives a zone shows this one control. Inside that profile `onChoose`
 * moves the focus to the zone choice instead of opening the address again. `inline` is a text link inside a line of
 * text that already names the species; its accessible name keeps the species (no button height, the distribution has no room for one).
 * The species page opens in the tab of the view that shows the action (`tab`, US-QS-32, SG-NAV-08): the Sammlung's views pass
 * "collection"; a place that belongs to no tab keeps "Entdecken". In a layer, `replace` swaps the layer's entry for the page, so
 * Back lands on the view below the layer, not on the open layer (SG-NAV-05, Q-32).
 */
export function LightNeedAction(props: {
  speciesId: string;
  speciesName: string;
  onChoose?: () => void;
  inline?: boolean;
  tab?: PageTab;
  replace?: boolean;
}) {
  const label = t("need.labelFor", { name: props.speciesName });
  const onChoose = props.onChoose;
  const tab = props.tab ?? DEFAULT_TAB;
  const page = pushedPageLink(
    tab,
    "species",
    props.speciesId,
    `?sheet=${CARE_SHEET}&${LANDING_PARAM}=${LANDING_VALUE}`,
  );
  const replace = props.replace ? { replace: true } : {};
  if (props.inline)
    return (
      <Link
        {...page}
        {...replace}
        aria-label={label}
        className="font-semibold text-foreground underline underline-offset-2"
      >
        {t("need.action")}
      </Link>
    );
  if (onChoose !== undefined)
    return (
      <Button type="button" variant="tinted" size="sm" aria-label={label} onClick={onChoose}>
        {t("need.action")}
      </Button>
    );
  return (
    <Button asChild variant="tinted" size="sm">
      <Link {...page} {...replace} aria-label={label}>
        {t("need.action")}
      </Link>
    </Button>
  );
}
