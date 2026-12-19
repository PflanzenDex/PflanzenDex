import type { ReactNode } from "react";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import {
  DEFAULT_TAB,
  useParentBack,
  type PageTab,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PlantLoader } from "@/shared/patterns/states/plant-loader/plant-loader";
import {
  RequestState,
  type RequestStatus,
} from "@/shared/patterns/states/request-state/request-state";
import { CardSectionLevel } from "../card-more/card-more";

/** The level of the card name: the one h1 of a page of its own, an h2 in the pane beside a list (DS-59). */
const headingOf = (embedded: boolean): "h1" | "h2" => (embedded ? "h2" : "h1");

/**
 * The way back of a card that stands in no tab, as the match card of "Freunde" (US-TAU-01, issue 2931): the label of the chevron, what
 * the chevron does (`usePlaceBack`: one entry back when the app pushed the page, else a replace by the parent) and the parent
 * that the empty state of a card that is not there leads to.
 */
export type CardBack = { label: string; onBack: () => void; parent: string };

type CardPageProps = {
  /** Beside its list, from 1024 px (the pane): the title is a level-2 heading. */
  embedded: boolean;
  /** The name of the card, or the id of the address while the card is not known. */
  title: string;
  status: Exclude<RequestStatus, "empty">;
  errorText: string | undefined;
  onRetry: () => void;
  loadingText: string;
  /** What the page says when there is no card (SG-NAV-09); the way back is the chevron's own label. */
  gone: { title: string; description?: string };
  /** The details of the card, or `null` for one that has none. */
  children: ReactNode;
} & (
  | {
      /** The tab the card stands in: the chevron is named after it and leads to its list (`useParentBack`). */
      tab: PageTab;
      back?: undefined;
    }
  | { tab?: undefined; back: CardBack }
);

/**
 * The page of the details of a card ("Mehr", US-QS-32, HIG object details): a page of its own, pushed in the stack of the tab
 * the card stands in (`/collection/card/<species>`, `/discover/card/<species>`), not a sheet. The header carries the way back,
 * named after the tab, and the name of the card as its one h1 (a level-2 heading beside a list, from 1024 px, where the list
 * owns the h1); while the card loads or fails the title is the species of the address, so the page never has no heading
 * (SG-HEAD-04). A card that cannot be found says so with the way back, never a silent fallback to the list (SG-NAV-09, P-10).
 * The sections of the details sit one level below the title (`CardSectionLevel`, SG-HEAD-03). The page has no card around it.
 * A card that stands in no tab (the match card, US-TAU-01) brings its own way back (`back`) instead of a tab.
 */
export function CardPage(props: CardPageProps) {
  const tabBack = useParentBack(props.tab ?? DEFAULT_TAB, "card");
  const { label, onBack, parent } = props.back ?? tabBack;
  const found = props.status === "ready" && props.children !== null;
  const { description } = props.gone;
  return (
    <FullView
      title={props.title}
      heading={headingOf(props.embedded)}
      back={{ label, onBack }}
      className="max-w-xl"
    >
      <RequestState
        status={props.status}
        {...(props.errorText === undefined ? {} : { errorText: props.errorText })}
        onRetry={props.onRetry}
        loader={<PlantLoader label={props.loadingText} size="lg" className="mx-auto my-8 flex" />}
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
    </FullView>
  );
}
