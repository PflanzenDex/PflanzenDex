import type { ReactNode } from "react";
import { useLocation } from "react-router";
import type { Species } from "@pflanzendex/core";
import {
  LayerOpener,
  LayerSheet,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { OFFLINE_NOTE } from "@/shared/patterns/states/request-state/request-state";
import {
  useOpenPage,
  useParentBack,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "../../shared/data";
import { useProfile, useSearch, useSearchText, useSend } from "../species-hooks";
import { SpeciesProfile } from "../profile-view/profile-view";
import { SpeciesSearch } from "../search-view/search-view";
import type { QuickFilters } from "../search-view/search-filters/search-filters";
import { ProposalForm } from "../proposal/proposal-form/proposal-form";
import { ProfileSkeleton } from "../profile-view/profile-view.skeleton";
import { PROFILE_CARD } from "../profile-view/profile-card";
import table from "./species-page.de.json";

const t = texts(table);

/** The layer with the proposal form (`?sheet=propose`, US-QS-21). */
const PROPOSE_LAYER = "propose";
/** The layer with my care profile of the species (`?sheet=care`, US-BES-09, US-QS-21). */
const CARE_LAYER = "care";
/** History state of the page that a saved proposal opened: it says so in one line, until the keeper leaves the page (US-QS-32). */
const PROPOSAL_SAVED = "proposalSaved";
/**
 * The opener of the care profile in the action bar: 48 px at normal text like before, but it grows with its label at a
 * larger text size. The side padding is 20 px at any text size (the value of `px-5` at normal text), so "Pflegeprofil"
 * fits the button at 200 % text (issue 1217).
 */
const CARE_OPENER = "h-auto min-h-12 px-[20px] py-0";

type SpeciesPageProps = {
  api: string;
  token: () => Promise<string | undefined>;
  onChoose: (species: Species) => void;
  /**
   * The species page of a tab (US-QS-32): the page shows the profile of this species, the one the address names (a link
   * from another area, e.g. the Pokédex, US-POK-09). Without it the page is the search of the catalog.
   */
  openId?: string | null;
  /** The tab whose stack holds the species page; "Entdecken" for a link that belongs to no tab. */
  tab?: PageTab;
  /** Start the search with this text (a bought wish whose species is not in the catalog yet, US-WUN-05). */
  initialSearch?: string;
  /**
   * A section below the profile of a species that another module provides, e.g. my care profile (US-BES-09, US-QS-14);
   * the app wires it (`catalog` does not know `collection`).
   */
  profileSection?: (species: Species) => ReactNode;
  /** Shown below the title of a destination (Entdecken, mode Katalog): the headings are h2 (US-QS-14). */
  embedded?: boolean;
  /**
   * The chips "Leicht" and "Noch nicht gefangen" under the search field, with the ids of the caught species that the app
   * reads from `pokedex` (`null` while unknown); only "Entdecken" sets it, so the collection's hand-over has no chips
   * (US-QS-15, US-QS-21, owner decision d-166, issue 2587).
   */
  quickFilters?: QuickFilters;
};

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
  const search = useSearch(props.api, props.token, searchText);
  const openPage = useOpenPage();
  // A page opened from the proposal layer replaces the layer's entry (`useOpenPage`), so Back never returns to the form.
  const open = (id: string, saved = false) =>
    openPage("discover", "species", id, saved ? { state: { [PROPOSAL_SAVED]: true } } : {});
  const send = useSend(props.api, props.token, (id) => open(id, true));
  return (
    <>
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
          <ProposalForm start={searchText} onSend={send} onExisting={open} />
        </LayerSheet>
      </SpeciesSearch>
    </>
  );
}

/**
 * The species page, pushed in the stack of its tab (US-QS-32, SG-NAV-04): the profile of the species the address names, with
 * the chevron of the tab as its way back. A species that cannot be read shows its error with a link to that tab, never a
 * silent fall back to the search (SG-NAV-09, P-10).
 */
function ProfilePage(props: SpeciesPageProps & { openId: string }) {
  const profile = useProfile(props.api, props.token, props.openId);
  const { onBack, label, parent } = useParentBack(props.tab ?? "discover", "species");
  const fresh = (useLocation().state as Record<string, unknown> | null)?.[PROPOSAL_SAVED] === true;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {/* A saved proposal is a success: the neutral status look of StatusNote, no amber (F-0246, SG-COLOR-04). */}
      {fresh && (
        <p role="status" className="rounded-lg border border-border p-3">
          {t("proposalSaved")}
        </p>
      )}
      {profile.status === "pending" && <ProfileSkeleton />}
      {profile.status === "error" && profile.error && (
        <EmptyState
          variant="error"
          // A page of its own has no other heading than this title (SG-STATE-01); beside a list the list's page owns the h1.
          level={props.embedded ? 2 : 1}
          title={t("error.title")}
          description={refusalText(profile.error)}
          action={{ label, to: parent, replace: true }}
        />
      )}
      {profile.status === "ready" && profile.value && (
        <>
          {profile.offline && (
            <p role="status" className="text-sm text-muted-foreground">
              {OFFLINE_NOTE}
            </p>
          )}
          <SpeciesProfile
            species={profile.value}
            onChoose={() => props.onChoose(profile.value as Species)}
            back={{ label, onBack }}
            embedded={props.embedded}
            extra={
              props.profileSection && (
                <LayerOpener id={CARE_LAYER} className={CARE_OPENER}>
                  {t("care.opener")}
                </LayerOpener>
              )
            }
          />
          {props.profileSection && (
            <LayerSheet id={CARE_LAYER} title={t("care.layer")}>
              {props.profileSection(profile.value)}
            </LayerSheet>
          )}
        </>
      )}
    </div>
  );
}

/**
 * The catalog of the species (US-BES-01): the search, or, when the address names a species (`openId`), its page. "Choose"
 * reports the species outward; the specimen for it is created by `collection` (US-BES-02), the app wires both (`catalog`
 * does not know `collection`).
 */
export function SpeciesPage(props: SpeciesPageProps) {
  return (
    <div className={PROFILE_CARD}>
      {props.openId ? (
        <ProfilePage {...props} openId={props.openId} />
      ) : (
        <CatalogSearch {...props} />
      )}
    </div>
  );
}
