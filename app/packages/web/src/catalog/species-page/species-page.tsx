import { useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import {
  LayerOpener,
  LayerSheet,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { useOpenPage, useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "../../shared/data";
import { useProfile, useSearch, useSearchText, useSend } from "../species-hooks";
import { useCatalogFilters } from "../search-view/search-filters/search-filters";
import { SpeciesProfile } from "../profile-view/profile-view";
import { SpeciesSearch } from "../search-view/search-view";
import { ProposalForm } from "../proposal/proposal-form/proposal-form";
import { ProfileSkeleton } from "../profile-view/profile-view.skeleton";
import { PANE_CARD, PROFILE_CARD } from "../profile-view/profile-card";
import { ReproposeLayer, SavedNotes, profileActions } from "./repropose/repropose";
import type { SpeciesPageProps } from "./species-page.props";
import table from "./species-page.de.json";

const t = texts(table);

/** The layer with the proposal form (`?sheet=propose`, US-QS-21). */
const PROPOSE_LAYER = "propose";
/** The layer with my care profile of the species (`?sheet=care`, US-BES-09, US-QS-21). */
const CARE_LAYER = "care";
/** History state of the page that a saved proposal opened: it says so in one line, until the keeper leaves the page (US-QS-32). */
const PROPOSAL_SAVED = "proposalSaved";
/**
 * The opener of the care profile in the action bar: 48 px at normal text, more when its label grows with the text size. The
 * side padding is 20 px at any text size (`px-5` at normal text), so "Pflegeprofil" fits the button at 200 % (issue 1217).
 */
const CARE_OPENER = "h-auto min-h-12 min-w-min flex-1 px-[20px] py-0";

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
 * replacing its entry with the page, so Back never returns to the form.
 */
function CatalogSearch(props: SpeciesPageProps) {
  const [searchText, setSearchText] = useSearchText(props.initialSearch);
  const propose = useLayer(PROPOSE_LAYER);
  // The filters live in the address; the server applies them to the search and the list is its answer (FR-BES-24).
  const { filters } = useCatalogFilters(props.quickFilters === true);
  const search = useSearch(props.api, props.token, searchText, filters);
  const openPage = useOpenPage();
  // A page opened from the proposal layer replaces the layer's entry (`useOpenPage`), so Back never returns to the form.
  const open = (id: string, saved = false) =>
    openPage("discover", "species", id, saved ? { state: { [PROPOSAL_SAVED]: true } } : {});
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

/**
 * The error of a species that cannot be read, with the link to its tab (SG-NAV-09, P-10). A page of its own has no other
 * heading than this title (SG-STATE-01); beside a list the list's page owns the h1. In the side pane the card has no
 * padding (US-QS-32, DS-59), so the error brings its own.
 */
function ProfileError(
  props: { error: ApiError; pane: boolean; notes: ReactNode } & Pick<
    ReturnType<typeof useParentBack>,
    "label" | "parent"
  >,
) {
  return (
    <div className={props.pane ? "p-7" : undefined}>
      <Stack>
        {props.pane && props.notes}
        <EmptyState
          variant="error"
          level={props.pane ? 2 : 1}
          title={t("error.title")}
          description={refusalText(props.error)}
          action={{ label: props.label, to: props.parent, replace: true }}
        />
      </Stack>
    </div>
  );
}

/**
 * The species page, pushed in the stack of its tab (US-QS-32, SG-NAV-04): the profile of the species the address names, with
 * the chevron of the tab as its way back. A species that cannot be read shows its error with a link to that tab, never a
 * silent fall back to the search (SG-NAV-09, P-10). In the side pane (`embedded`) the profile has a title bar of its own:
 * the lines of the page then stand in the region under the bar.
 */
function ProfilePage(props: SpeciesPageProps & { openId: string }) {
  const profile = useProfile(props.api, props.token, props.openId);
  const { onBack, label, parent } = useParentBack(props.tab ?? "discover", "species");
  const fresh = (useLocation().state as Record<string, unknown> | null)?.[PROPOSAL_SAVED] === true;
  const [again, setAgain] = useState<"sent" | "left" | null>(null);
  const species = profile.status === "ready" ? profile.value : undefined;
  const pane = props.embedded === true;
  const notes = <SavedNotes saved={fresh ? t("proposalSaved") : null} again={again} />;
  return (
    <Stack fill>
      {!pane && notes}
      {profile.status === "pending" && <ProfileSkeleton pane={pane} />}
      {profile.status === "error" && profile.error && (
        <ProfileError
          error={profile.error}
          pane={pane}
          notes={notes}
          label={label}
          parent={parent}
        />
      )}
      {species && (
        <>
          <SpeciesProfile
            species={species}
            {...profileActions(species, props.onChoose)}
            back={{ label, onBack }}
            embedded={props.embedded}
            {...(pane ? { notice: notes } : {})}
            extra={
              props.profileSection && (
                <LayerOpener id={CARE_LAYER} className={CARE_OPENER}>
                  {t("care.opener")}
                </LayerOpener>
              )
            }
          />
          <ReproposeLayer
            api={props.api}
            token={props.token}
            species={species}
            tab={props.tab ?? "discover"}
            onSaved={() => setAgain("sent")}
            onLeft={() => setAgain("left")}
          />
          {props.profileSection && (
            <LayerSheet id={CARE_LAYER} title={t("care.layer")}>
              {props.profileSection(species)}
            </LayerSheet>
          )}
        </>
      )}
    </Stack>
  );
}

/**
 * The catalog of the species (US-BES-01): the search, or, when the address names a species (`openId`), its page. "Choose"
 * reports the species outward; the specimen for it is created by `collection` (US-BES-02), the app wires both (`catalog`
 * does not know `collection`).
 */
export function SpeciesPage(props: SpeciesPageProps) {
  // The profile in the side pane is a card without padding: its title bar and its region carry their own (US-QS-32, DS-59).
  const pane = props.embedded === true && Boolean(props.openId);
  return (
    <div className={pane ? PANE_CARD : PROFILE_CARD}>
      {props.openId ? (
        <ProfilePage {...props} openId={props.openId} />
      ) : (
        <CatalogSearch {...props} />
      )}
    </div>
  );
}
