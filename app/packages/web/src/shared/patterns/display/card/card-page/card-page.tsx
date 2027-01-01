import { useId, type ReactNode } from "react";
import { FLAT_GROUPS } from "@/shared/lists/grouped-list/flat-groups/flat-groups";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import {
  DEFAULT_TAB,
  useParentBack,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PaneRegion } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-pane/pane-region/pane-region";
import {
  PANE_BAR,
  PANE_BODY,
  PANE_CARD,
} from "@/shared/patterns/responsive/layer-sheet/layer-host/page-slot/pane-classes";
import {
  RequestState,
  type RequestStatus,
} from "@/shared/patterns/states/request-state/request-state";
import { CardSectionLevel } from "../card-more/card-more";
import { CardPageSkeleton } from "./card-page.skeleton";

/**
 * The way back of a card that stands in no tab, as the match card of "Freunde" (US-TAU-01, issue 2931): the label of the chevron, what
 * the chevron does (`usePlaceBack`: one entry back when the app pushed the page, else a replace by the parent) and the parent
 * that the empty state of a card that is not there leads to.
 */
export type CardBack = { label: string; onBack: () => void; parent: string };

/** The level of the card name: the one h1 of a page of its own, an h2 in the pane beside a list (DS-59). */
const headingOf = (embedded: boolean): "h1" | "h2" => (embedded ? "h2" : "h1");

type CardPageProps = {
  /** Beside its list, from 1024 px (the pane): the page has the pane's title bar, and the title is a level-2 heading. */
  embedded: boolean;
  /** The name of the card, or a word for the page while the card is not known or not there, never an id (SG-NAV-09). */
  title: ReactNode;
  status: Exclude<RequestStatus, "empty">;
  errorText: string | undefined;
  onRetry: () => void;
  loadingText: string;
  /** The loaded card starts with a picture in a card box (the collector card): the skeleton takes that shape. */
  picture?: boolean;
  /** What the page says when there is no card (SG-NAV-09); the way back is the chevron's own label. */
  gone: { title: string; description?: string };
  /** The details of the card, or `null` for one that has none. */
  children: ReactNode;
  /** At most two actions at the end of the title bar (DS-62), such as previous and next card. */
  actions?: PageActions;
} & (
  | {
      /** The tab the card stands in: the chevron is named after it and leads to its list (`useParentBack`). */
      tab: PageTab;
      back?: undefined;
    }
  | { tab?: undefined; back: CardBack }
);

/**
 * The card page in the side pane (US-QS-32, DS-59, SG-HEAD-02, issue 2962): the shape of every page there, the card with the
 * title bar (the way back and the name) over the one region that scrolls (`pane-classes`). A grouped list of the card shows
 * flat rows there, because the pane is already a card (SG-SHAPE-06, issue 3239). The page of my care profile of a species
 * takes the same shape (US-BES-09).
 */
export function CardPane(props: {
  title: ReactNode;
  back: { label: string; onBack: () => void };
  actions: PageActions | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className={PANE_CARD}>
      <section aria-labelledby={id} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div data-pane-bar className={PANE_BAR}>
          <PageHeader
            bar
            sticky={false}
            heading={headingOf(true)}
            headingId={id}
            title={props.title}
            back={props.back}
            {...(props.actions ? { actions: props.actions } : {})}
          />
        </div>
        <PaneRegion data-pane-body="" {...FLAT_GROUPS} className={PANE_BODY}>
          <Stack>{props.children}</Stack>
        </PaneRegion>
      </section>
    </div>
  );
}

/**
 * The page of the details of a card ("Mehr", US-QS-32, HIG object details): a page of its own, pushed in the stack of the tab
 * the card stands in (`/collection/card/<species>`, `/discover/card/<species>`), not a sheet. The header carries the way back,
 * named after the tab, and the name of the card as its one h1 (a level-2 heading beside a list, from 1024 px, where the list
 * owns the h1); while the card loads, fails or is not there the title is a word for the page, so the page never has no heading
 * (SG-HEAD-04). A card that cannot be found says so with the way back, never a silent fallback to the list (SG-NAV-09, P-10).
 * The sections of the details sit one level below the title (`CardSectionLevel`, SG-HEAD-03). As a page of its own it has no
 * card around it; in the pane it is a card with the title bar of every page there.
 * A card that stands in no tab (the match card, US-TAU-01) brings its own way back (`back`) instead of a tab.
 */
export function CardPage(props: CardPageProps) {
  const tabBack = useParentBack(props.tab ?? DEFAULT_TAB, "card");
  const { label, onBack, parent } = props.back ?? tabBack;
  const found = props.status === "ready" && props.children !== null;
  const { description } = props.gone;
  const actions = props.actions ? { actions: props.actions } : {};
  const content = (
    <RequestState
      status={props.status}
      {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
      onRetry={props.onRetry}
      skeleton={<CardPageSkeleton label={props.loadingText} picture={props.picture ?? false} />}
      skeletonAtOnce
    >
      {found ? (
        <CardSectionLevel value={props.embedded ? 3 : 2}>{props.children}</CardSectionLevel>
      ) : (
        <EmptyState
          title={props.gone.title}
          {...(description === undefined ? {} : { description })}
          action={{ label, to: parent, replace: true }}
          level={props.embedded ? 3 : 2}
        />
      )}
    </RequestState>
  );
  if (props.embedded)
    return (
      <CardPane title={props.title} back={{ label, onBack }} actions={props.actions}>
        {content}
      </CardPane>
    );
  return (
    <FullView title={props.title} heading={headingOf(false)} back={{ label, onBack }} {...actions}>
      {content}
    </FullView>
  );
}
