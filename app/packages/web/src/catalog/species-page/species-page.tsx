import { useState } from "react";
import { Navigate, useLocation } from "react-router";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useLeaveLayerFor } from "@/shared/patterns/responsive/layer-sheet/use-layer.leave-for";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import {
  pushedPageLink,
  useOpenPage,
  useParentBack,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "../../shared/data";
import { useSearch, useSearchText, useSend, useShownProfile } from "../species-hooks";
import { useCatalogFilters } from "../search-view/search-filters/search-filters";
import { SpeciesProfile } from "../profile-view/profile-view";
import { SpeciesSearch } from "../search-view/search-view";
import { ProposalForm } from "../proposal/proposal-form/proposal-form";
import { ProfileSkeleton } from "../profile-view/profile-view.skeleton";
import { PANE_CARD } from "@/shared/patterns/responsive/layer-sheet/layer-host/page-slot/pane-classes";
import { PROFILE_PAGE } from "../profile-view/profile-card";
import { ProfileError } from "./profile-error/profile-error";
import { careSheetSearch, isCarePage } from "./care-page/care-address";
import { CareOpener, CarePage } from "./care-page/care-page";
import { useSpeciesTab } from "./use-species-tab";
import { ReproposeLayer, SavedNotes, profileActions } from "./repropose/repropose";
import { useTradeNamePage } from "./trade-name/trade-name";
import type { SpeciesPageProps } from "./species-page.props";
import table from "./species-page.de.json";

const t = texts(table);

/** The layer with the proposal form (`?sheet=propose`, US-QS-21). */
const PROPOSE_LAYER = "propose";
/** History state of the page that a saved proposal opened: it says so in one line, until the keeper leaves the page (US-QS-32). */
const PROPOSAL_SAVED = "proposalSaved";

function SearchFailure(props: { error: ApiError; onRetry: () => void }) {
  return (
    <EmptyState
      variant="error"
      title={t("search.failed")}
      description={refusalText(props.error)}
      action={{ label: t("search.retry"), onClick: props.onRetry }}
    />
  );
}

/**
 * The search of the catalog (US-BES-01, US-QS-21): a hit opens the species page of "Entdecken" as a page of its own, pushed on
 * the catalog, so Back and the chevron return to the same search (US-QS-32, SG-NAV-04). The proposal layer is left by
 * replacing its entry with the page, so Back never returns to the form; over the guard of typed input it closes first
 * (`useLeaveLayerFor`).
 */
function CatalogSearch(props: SpeciesPageProps) {
  const [searchText, setSearchText] = useSearchText(props.initialSearch);
  const propose = useLayer(PROPOSE_LAYER);
  // The filters live in the address; the server applies them to the search and the list is its answer (FR-BES-24).
  const { filters } = useCatalogFilters(props.quickFilters === true);
  const search = useSearch(props.api, props.token, searchText, filters);
  const openPage = useOpenPage();
  const leaveProposal = useLeaveLayerFor(PROPOSE_LAYER);
  // A page opened from the proposal layer takes the place of the layer's entry, so Back never returns to the form.
  const open = (id: string, saved = false) =>
    leaveProposal((overPage) =>
      openPage("discover", "species", id, {
        ...(saved ? { state: { [PROPOSAL_SAVED]: true } } : {}),
        ...(overPage ? { replace: false } : {}),
      }),
    );
  const send = useSend(props.api, props.token, (id) => open(id, true));
  return (
    <Stack fill>
      {search.error && <SearchFailure error={search.error} onRetry={search.retry} />}
      <SpeciesSearch
        searchText={searchText}
        hit={search.hit}
        more={search.more}
        loading={search.loading}
        failed={search.error !== null}
        onSearch={setSearchText}
        onOpen={open}
        onPropose={() => propose.openLayer()}
        embedded={props.embedded}
        quickFilters={props.quickFilters}
      >
        <LayerSheet id={PROPOSE_LAYER} title={t("propose.layer")}>
          <ProposalForm
            start={searchText}
            {...(props.proposalZone === undefined ? {} : { startZone: props.proposalZone })}
            onSend={send}
            onExisting={open}
          />
        </LayerSheet>
      </SpeciesSearch>
    </Stack>
  );
}

/** The address of a merged cultivar entry moves on to the entry that took it over, so no one lands on nothing (US-VAR-03, P-10). */
function MovedSpecies({ tab, id }: { tab: PageTab; id: string }) {
  const { search, state } = useLocation();
  return <Navigate to={pushedPageLink(tab, "species", id, search).to} state={state} replace />;
}

/**
 * The species page, pushed in the stack of its tab (US-QS-32, SG-NAV-04): the profile of the species the address names, with
 * the chevron of the tab as its way back. A species that cannot be read shows its error with a link to that tab, never a
 * silent fall back to the search (SG-NAV-09, P-10). In the side pane (`embedded`) the profile has a title bar of its own:
 * the lines of the page then stand in the region under the bar.
 */
function ProfilePage(props: SpeciesPageProps & { openId: string }) {
  const shown = useShownProfile(props.api, props.token, props.openId, props.parts);
  const { onBack, label, parent } = useParentBack(props.tab ?? "discover", "species");
  const fresh = (useLocation().state as Record<string, unknown> | null)?.[PROPOSAL_SAVED] === true;
  const [again, setAgain] = useState<"sent" | "left" | null>(null);
  const shownTab = useSpeciesTab();
  const pane = props.embedded === true;
  const trade = useTradeNamePage(props, shown, pane);
  const { species } = trade;
  const notes = <SavedNotes saved={fresh ? t("proposalSaved") : null} again={again} />;
  if (species?.mergedFrom) return <MovedSpecies tab={props.tab ?? "discover"} id={species.id} />;
  return (
    <Stack fill>
      {!pane && notes}
      {trade.waiting && (
        <ProfileSkeleton
          pane={pane}
          picture={props.profilePicture !== undefined}
          {...(pane ? { notice: notes } : {})}
        />
      )}
      {shown.error && (
        <ProfileError error={shown.error} pane={pane} notes={notes} label={label} parent={parent} />
      )}
      {species && (
        <>
          <SpeciesProfile
            species={species}
            {...profileActions(species, props.onChoose)}
            back={{ label, onBack }}
            embedded={props.embedded}
            picture={props.profilePicture}
            parts={props.parts}
            shownTab={shownTab}
            {...(pane ? { notice: notes } : {})}
            edit={props.profileSection && <CareOpener />}
            tab={props.tab}
            tradeNames={trade.slot}
          />
          {trade.layer}
          <ReproposeLayer
            api={props.api}
            token={props.token}
            species={species}
            tab={props.tab ?? "discover"}
            onSaved={() => setAgain("sent")}
            onLeft={() => setAgain("left")}
          />
        </>
      )}
    </Stack>
  );
}

/**
 * An address that names a species: its page, or above it the page of my care profile (`?page=`). The address of the former
 * sheet leads there (US-QS-32, Q-98).
 */
function NamedSpecies(props: SpeciesPageProps & { openId: string }) {
  const { search, state } = useLocation();
  const careSheet = careSheetSearch(search);
  if (careSheet !== null) return <Navigate to={{ search: careSheet }} state={state} replace />;
  const section = props.profileSection;
  if (section && isCarePage(search)) return <CarePage {...props} section={section} />;
  // The profile in the side pane is a card without padding: its title bar and its region carry their own (DS-59).
  return (
    <div className={props.embedded === true ? PANE_CARD : PROFILE_PAGE}>
      <ProfilePage {...props} />
    </div>
  );
}

/**
 * The catalog of the species (US-BES-01): the search, or, when the address names a species (`openId`), its page. "Choose"
 * reports the species outward; the specimen for it is created by `collection` (US-BES-02), the app wires both (`catalog`
 * does not know `collection`).
 */
export function SpeciesPage(props: SpeciesPageProps) {
  if (props.openId) return <NamedSpecies {...props} openId={props.openId} />;
  return (
    <div className={PROFILE_PAGE}>
      <CatalogSearch {...props} />
    </div>
  );
}
