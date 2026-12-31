import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import type { Species } from "@pflanzendex/core";
import { DiscoverPage } from "@/discover";
import { DeckNoteHost } from "@/app/flows";
import type { DeckNoteHost as NoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import { SpeciesPage } from "@/catalog";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { SammlungHeader } from "@/app/destinations/collection-area/sammlung-header/sammlung-header";
import { SectionSwipe } from "@/shared/patterns/elements/side-swipe/section-swipe/section-swipe";
import { DISCOVER_VIEWS, useDiscoverView, useSuggestionsOn } from "./discover-view";
import { DiscoverModeSkeleton } from "./discover-body/discover-body";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./discover-area.de.json";

const t = texts(table);

/**
 * The light zone of "Discover for <zone>" from the address (`?zone=3`, US-ENT-07); anything but 2 to 4 means no filter, so
 * `?zone=1` shows the plain deck without a zone line. In the catalog the same parameter is the zone the proposal form
 * starts with.
 */
function zoneOf(value: string | null): number | undefined {
  const n = Number(value);
  return value !== null && Number.isInteger(n) && n >= 2 && n <= 4 ? n : undefined;
}

type Token = () => Promise<string | undefined>;

/**
 * The gesture note of the first deck (US-ENT-01, US-ONB-07): `discover` does not know the onboarding flows, so the app hands it
 * the host. The deck of "Entdecken" asks only for its own occasion, `deck_gestures`.
 */
const deckNoteHost =
  (api: string, token: Token): NoteHost =>
  (children) => (
    <DeckNoteHost api={api} token={token} occasion="deck_gestures">
      {children}
    </DeckNoteHost>
  );

/**
 * The mode "Katalog" (US-QS-21): the species page with the chips "Leicht" and "Noch nicht gefangen" (US-QS-15, issue 2587).
 * The server applies the filters, "Noch nicht gefangen" included, so the page reads no caught species itself (FR-BES-24).
 */
function CatalogMode(props: {
  api: string;
  token: Token;
  onChoose: (species: Species) => void;
  profileSection: (speciesId: string, onCancel: () => void) => ReactNode;
  /** The catalog picture at the top of a species profile (US-POK-03); the app wires it. */
  profilePicture?: ((species: Species) => ReactNode) | undefined;
  searchStart?: string | undefined;
  /** The light zone the proposal form starts with (`&zone=<n>` of "Art vorschlagen" of a deck for one zone, US-ENT-07). */
  proposalZone?: number | undefined;
}) {
  return (
    <SpeciesPage
      api={props.api}
      token={props.token}
      onChoose={props.onChoose}
      openId={null}
      profileSection={props.profileSection}
      {...(props.profilePicture ? { profilePicture: props.profilePicture } : {})}
      embedded
      quickFilters
      {...(props.searchStart ? { initialSearch: props.searchStart } : {})}
      {...(props.proposalZone === undefined ? {} : { proposalZone: props.proposalZone })}
    />
  );
}

/**
 * The destination "Entdecken" (US-QS-14): a switch between the suggestions as cards (`discover`) and the species
 * catalog with its search and proposal (`catalog`). The app wires the modules (they do not know each other); every
 * mode is a lazy part that loads only when it is chosen, so the swipe cards and the catalog stay out of the shell.
 * The title area carries the one main heading, so the modes show their names as section headings.
 */
export function DiscoverArea(props: {
  api: string;
  token: Token;
  /** The species chosen in the catalog goes to the creation of a specimen (US-BES-02); the app wires it. */
  onChoose: (species: Species) => void;
  /** The content of the page of my care profile of a species (US-BES-09, US-QS-32); the app wires it. */
  profileSection: (speciesId: string, onCancel: () => void) => ReactNode;
  /** The catalog picture at the top of a species profile (US-POK-03); the app wires it. */
  profilePicture?: ((species: Species) => ReactNode) | undefined;
  /** The catalog search starts with this text while a bought wish is on its way to the specimen (US-WUN-05). */
  searchStart?: string;
  /** The pushed species page beside the catalog (US-QS-32, DS-59): the frame shows it in its pane from 1024 px. */
  page?: ReactNode;
  /** The signed-in account: the stack keeps its cards on this device under it (US-ENT-01, US-ENT-12); the app wires it. */
  account?: string;
}) {
  const { view, choose } = useDiscoverView();
  const zone = zoneOf(useSearchParams()[0].get("zone"));
  // Without the suggestions (function "discover" or wishlist switched off, US-ONB-09) only the catalog is offered.
  const options = useSuggestionsOn()
    ? DISCOVER_VIEWS
    : DISCOVER_VIEWS.filter((o) => o.value === "catalog");
  return (
    <LayerHost className="min-h-0" page={props.page}>
      <SammlungHeader
        title={t("page.title")}
        switchLabel={t("switch.label")}
        view={view}
        options={options}
        onChoose={choose}
        body={
          <SectionSwipe>
            <Suspense fallback={<DiscoverModeSkeleton view={view} />}>
              {view === "catalog" ? (
                <CatalogMode
                  api={props.api}
                  token={props.token}
                  onChoose={props.onChoose}
                  profileSection={props.profileSection}
                  profilePicture={props.profilePicture}
                  searchStart={props.searchStart}
                  proposalZone={zone}
                />
              ) : (
                <DiscoverPage
                  // Each zone filter has a stack of its own (US-ENT-07): "Alle Vorschläge zeigen" opens the unfiltered one.
                  key={zone ?? "all"}
                  api={props.api}
                  token={props.token}
                  embedded
                  noteHost={deckNoteHost(props.api, props.token)}
                  {...(props.account === undefined ? {} : { account: props.account })}
                  {...(zone === undefined ? {} : { zone })}
                />
              )}
            </Suspense>
          </SectionSwipe>
        }
      />
    </LayerHost>
  );
}
