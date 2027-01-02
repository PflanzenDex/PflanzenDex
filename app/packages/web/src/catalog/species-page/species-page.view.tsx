// The page of one species: its profile with the layers and the lines that belong to it.
import { useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  pushedPageLink,
  useParentBack,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useShownInWalk, type Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { texts } from "@/shared/lib/text-rules/texts";
import { germanNameOf } from "@/shared/species-name/species-name";
import { SpeciesProfile } from "../profile-view/profile-view";
import { useShownProfile } from "../species-hooks";
import { CareOpener } from "./care-page/care-page";
import { ProfileError } from "./profile-error/profile-error";
import { ReproposeLayer, SavedNotes, profileActions } from "./repropose/repropose";
import { useTradeNamePage } from "./trade-name/trade-name";
import type { SpeciesPageProps } from "./species-page.props";
import { SpeciesHead, SpeciesLoading, speciesSteps } from "./species-page.walk";
import { useSpeciesTab } from "./use-species-tab";
import table from "./species-page.de.json";

const t = texts(table);

/** History state of the page that a saved proposal opened: it says so in one line, until the keeper leaves the page (US-QS-32). */
export const PROPOSAL_SAVED = "proposalSaved";

/** The address of a merged cultivar entry moves on to the entry that took it over, so no one lands on nothing (US-VAR-03, P-10). */
function MovedSpecies({ tab, id }: { tab: PageTab; id: string }) {
  const { search, state } = useLocation();
  return <Navigate to={pushedPageLink(tab, "species", id, search).to} state={state} replace />;
}

type Trade = ReturnType<typeof useTradeNamePage>;
type Back = { label: string; onBack: () => void };

/** The profile of a read species, with the layers that belong to it. */
function ReadSpecies(props: {
  page: SpeciesPageProps;
  species: NonNullable<Trade["species"]>;
  trade: Trade;
  back: Back;
  walk: Walk;
  notes: ReactNode;
  onAgain: (state: "sent" | "left") => void;
}) {
  const { page, species, trade } = props;
  const shownTab = useSpeciesTab();
  const actions = speciesSteps(props.walk);
  return (
    <>
      <SpeciesProfile
        species={species}
        {...profileActions(species, page.onChoose)}
        back={props.back}
        {...(actions ? { actions } : {})}
        embedded={page.embedded}
        picture={page.profilePicture}
        parts={page.parts}
        shownTab={shownTab}
        {...(page.embedded === true ? { notice: props.notes } : {})}
        edit={page.profileSection && <CareOpener />}
        tab={page.tab}
        tradeNames={trade.slot}
      />
      {trade.layer}
      <ReproposeLayer
        api={page.api}
        token={page.token}
        species={species}
        tab={page.tab ?? "discover"}
        onSaved={() => props.onAgain("sent")}
        onLeft={() => props.onAgain("left")}
      />
    </>
  );
}

/**
 * The species page, pushed in the stack of its tab (US-QS-32, SG-NAV-04): the profile of the species the address names, with
 * the chevron of the tab as its way back. A species that cannot be read shows its error with a link to that tab, never a
 * silent fall back to the search (SG-NAV-09, P-10). In the side pane (`embedded`) the profile has a title bar of its own:
 * the lines of the page then stand in the region under the bar. Everything it holds belongs to one species, so the caller
 * keys it by the id; a walk to a neighbour lives above it (US-QS-34).
 */
export function ProfilePage(props: SpeciesPageProps & { openId: string; walk: Walk }) {
  const { walk } = props;
  const shown = useShownProfile(props.api, props.token, props.openId, props.parts);
  const { onBack, label, parent } = useParentBack(props.tab ?? "discover", "species");
  const back = { label, onBack };
  const fresh = (useLocation().state as Record<string, unknown> | null)?.[PROPOSAL_SAVED] === true;
  const [again, setAgain] = useState<"sent" | "left" | null>(null);
  const pane = props.embedded === true;
  const trade = useTradeNamePage(props, shown, pane);
  const { species } = trade;
  const name =
    species && (germanNameOf(species.latinName, species.germanName) ?? species.latinName);
  useShownInWalk(walk, shown.error ? t("error.title") : name);
  const notes = <SavedNotes saved={fresh ? t("proposalSaved") : null} again={again} />;
  if (species?.mergedFrom) return <MovedSpecies tab={props.tab ?? "discover"} id={species.id} />;
  return (
    <Stack fill>
      {!pane && notes}
      {trade.waiting && (
        <SpeciesLoading
          walk={walk}
          back={back}
          pane={pane}
          picture={props.profilePicture !== undefined}
          notes={notes}
        />
      )}
      {shown.error && (
        <ProfileError
          error={shown.error}
          pane={pane}
          notes={notes}
          label={label}
          parent={parent}
          {...(walk.listed ? { head: <SpeciesHead walk={walk} back={back} pane={pane} /> } : {})}
        />
      )}
      {species && (
        <ReadSpecies
          page={props}
          species={species}
          trade={trade}
          back={back}
          walk={walk}
          notes={notes}
          onAgain={setAgain}
        />
      )}
    </Stack>
  );
}
