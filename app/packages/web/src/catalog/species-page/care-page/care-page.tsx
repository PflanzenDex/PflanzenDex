import { Link, useLocation, useNavigate } from "react-router";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import { CardPane } from "@/shared/patterns/display/card/card-page/card-page";
import { careProfileLink } from "@/shared/patterns/navigation/care-profile-link/care-profile-link";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { belowIs, useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PANE_CARD } from "@/shared/patterns/responsive/layer-sheet/layer-host/page-slot/pane-classes";
import { PageGuard } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/page-guard";
import { germanNameOf } from "@/shared/species-name/species-name";
import { PROFILE_PAGE } from "../../profile-view/profile-card";
import { useShownProfile } from "../../species-hooks";
import { ProfileError } from "../profile-error/profile-error";
import type { SpeciesPageProps } from "../species-page.props";
import table from "../species-page.de.json";
import { belowCarePage } from "./care-address";

const t = texts(table);

/** The button of the tab "Pflege" that pushes the page of my care profile (US-QS-32, SG-NAV-04). */
export function CareOpener() {
  const { pathname, search } = useLocation();
  return (
    <Button asChild variant="tinted">
      <Link {...careProfileLink(pathname, search)}>{t("care.opener")}</Link>
    </Button>
  );
}

/**
 * The chevron of the page: "Zurück zu <species>", the same step as system Back (SG-NAV-05). When the species page pushed
 * this one, it goes one entry back; for a direct link or another page below, it replaces the page by the species page on
 * its tab "Pflege", so it never leaves the app and never lands on another page than the label names.
 */
function useSpeciesBack(name: string | null) {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  return {
    label: name === null ? t("care.backUnknown") : t("care.back", { name }),
    onBack: () => {
      if (belowIs(state, (below) => below === pathname)) void navigate(-1);
      else void navigate({ search: belowCarePage(search) }, { replace: true, state });
    },
  };
}

type CarePageProps = SpeciesPageProps & {
  openId: string;
  section: NonNullable<SpeciesPageProps["profileSection"]>;
};

/**
 * My care profile of a species (US-BES-09): a page above the species page, not a sheet, because it holds values of the
 * keeper's own and several tasks (US-QS-32, SG-SHEET-01). The species is read for the name in the chevron only, so the form
 * loads with its own skeleton at once. A species that cannot be read says so like its species page (SG-NAV-09, P-10). From
 * 1024 px the page stands in the pane of the species (DS-59).
 */
export function CarePage(props: CarePageProps) {
  const shown = useShownProfile(props.api, props.token, props.openId);
  const parent = useParentBack(props.tab ?? "discover", "species");
  const { species } = shown;
  const name = species
    ? (germanNameOf(species.latinName, species.germanName) ?? species.latinName)
    : null;
  const back = useSpeciesBack(name);
  const { search } = useLocation();
  const pane = props.embedded === true;
  if (shown.error)
    return (
      <div className={pane ? PANE_CARD : PROFILE_PAGE}>
        <ProfileError
          error={shown.error}
          pane={pane}
          notes={null}
          label={parent.label}
          parent={parent.parent}
        />
      </div>
    );
  // No line of its own for the species: the form names it in its first heading, and one name stands once. The chevron and
  // "Abbrechen" of the form take the guarded step (SG-FORM-06).
  const view = (onBack: () => void) => {
    const content = props.section(props.openId, onBack);
    const step = { label: back.label, onBack };
    return pane ? (
      <CardPane title={t("care.title")} back={step} actions={undefined}>
        {content}
      </CardPane>
    ) : (
      <FullView title={t("care.title")} back={step}>
        {content}
      </FullView>
    );
  };
  return (
    <PageGuard onBack={back.onBack} parentSearch={belowCarePage(search)}>
      {view}
    </PageGuard>
  );
}
