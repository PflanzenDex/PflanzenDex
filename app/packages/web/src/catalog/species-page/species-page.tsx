import { Navigate, useLocation } from "react-router";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useLeaveLayerFor } from "@/shared/patterns/responsive/layer-sheet/use-layer.leave-for";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { useOpenPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { WalkArea } from "@/shared/patterns/navigation/walk/walk-area/walk-area";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "../../shared/data";
import { useSearch, useSearchText, useSend } from "../species-hooks";
import { useCatalogFilters } from "../search-view/search-filters/search-filters";
import { SpeciesSearch } from "../search-view/search-view";
import { ProposalForm } from "../proposal/proposal-form/proposal-form";
import { PANE_CARD } from "@/shared/patterns/responsive/layer-sheet/layer-host/page-slot/pane-classes";
import { PROFILE_PAGE } from "../profile-view/profile-card";
import { careSheetSearch, isCarePage } from "./care-page/care-address";
import { CarePage } from "./care-page/care-page";
import { PROPOSAL_SAVED, ProfilePage } from "./species-page.view";
import { useSpeciesWalk } from "./species-page.walk";
import type { SpeciesPageProps } from "./species-page.props";
import table from "./species-page.de.json";

const t = texts(table);

/** The layer with the proposal form (`?sheet=propose`, US-QS-21). */
const PROPOSE_LAYER = "propose";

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
 * the catalog, so Back and the chevron return to the same search (US-QS-32, SG-NAV-04). A hit of the list passes the order of
 * the list, so its page can step to the neighbours (US-QS-34); a species that the proposal opens belongs to no list. The
 * proposal layer is left by replacing its entry with the page, so Back never returns to the form; over the guard of typed
 * input it closes first (`useLeaveLayerFor`).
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
  const open = (id: string, state?: Record<string, unknown>) =>
    leaveProposal((overPage) =>
      openPage("discover", "species", id, {
        ...(state ? { state } : {}),
        ...(overPage ? { replace: false } : {}),
      }),
    );
  const send = useSend(props.api, props.token, (id) => open(id, { [PROPOSAL_SAVED]: true }));
  const openHit = (id: string) => open(id, walkState(search.hit.map((hit) => hit.id)));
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
        onOpen={openHit}
        onPropose={() => propose.openLayer()}
        embedded={props.embedded}
        quickFilters={props.quickFilters}
      >
        <LayerSheet id={PROPOSE_LAYER} title={t("propose.layer")}>
          <ProposalForm
            start={searchText}
            {...(props.proposalZone === undefined ? {} : { startZone: props.proposalZone })}
            onSend={send}
            onExisting={(id) => open(id)}
          />
        </LayerSheet>
      </SpeciesSearch>
    </Stack>
  );
}

/**
 * An address that names a species: its page, or above it the page of my care profile (`?page=`). The address of the former
 * sheet leads there (US-QS-32, Q-98). The walk to the neighbours stays over the pages, which are built anew for each species
 * (US-QS-34).
 */
function NamedSpecies(props: SpeciesPageProps & { openId: string }) {
  const { search, state } = useLocation();
  const walk = useSpeciesWalk(props);
  const careSheet = careSheetSearch(search);
  if (careSheet !== null) return <Navigate to={{ search: careSheet }} state={state} replace />;
  const section = props.profileSection;
  if (section && isCarePage(search))
    return <CarePage key={props.openId} {...props} section={section} />;
  // The profile in the side pane is a card without padding: its title bar and its region carry their own (DS-59).
  return (
    <WalkArea walk={walk}>
      <div className={props.embedded === true ? PANE_CARD : PROFILE_PAGE}>
        <ProfilePage key={props.openId} {...props} walk={walk} />
      </div>
    </WalkArea>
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
