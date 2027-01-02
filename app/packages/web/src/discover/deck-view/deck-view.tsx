import { useEffect, useRef, type ReactNode } from "react";
import { Banner, REFUSAL } from "@/shared/patterns/states/banner/banner";
import {
  RefusalRow,
  useRefusal,
} from "@/shared/patterns/elements/swipe-card/refusal-card/refusal-card";
import { useFitScreen } from "@/shared/patterns/elements/swipe-card/use-fit-screen";
import {
  RequestState,
  type RequestStatus,
} from "@/shared/patterns/states/request-state/request-state";
import { useLargeText } from "@/shared/patterns/display/card/card-picture/use-large-text";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import table from "../discover.de.json";
import { DiscoverPageSkeleton } from "../discover-page/discover-page.skeleton";
import type { StackState } from "../stack/stack-types";
import { useStack, type StackSource } from "../stack/use-stack";
import { Actions, DeckEmpty, ZoneNotice } from "./deck-states/deck-states";
import { Stack as CardStack } from "./deck-stack/deck-stack";
import type { Front } from "./deck-stack/front";
import { useDeck } from "./use-deck";
import { useDeckKeys } from "./use-deck-keys";

const t = texts(table);

/**
 * The column of the stack: at the normal size it keeps the height of one card and the card fills the free height, so the
 * stack fits one screen; at large text it takes its own height and the page scrolls (US-QS-32, SG-TYPE-04).
 */
const stackColumn = (large: boolean) =>
  cn("flex min-w-0 flex-col", !large && "min-h-[21rem] flex-1");

/**
 * With no card on top: the skeleton while a read or a write is on its way, the empty state where the account has no card at
 * all, else the failed read with "Erneut versuchen" (US-ENT-12, P-10). The empty state stays while it is read again.
 */
function statusOf(state: StackState, front: Front | null): RequestStatus {
  if (front !== null) return "ready";
  if (state.pending.length > 0) return "pending";
  if (state.empty !== null) return "ready";
  if (state.reading) return "pending";
  return state.loadError !== null || state.answered ? "error" : "pending";
}

/** A confirmed decision counts as the dismissal of the gesture note (US-ENT-01); what was confirmed before the view opened does not. */
function useOnDecided(confirmed: number, onDecided: (() => void) | undefined) {
  const seen = useRef(confirmed);
  useEffect(() => {
    if (confirmed <= seen.current) return;
    seen.current = confirmed;
    onDecided?.();
  }, [confirmed, onDecided]);
}

/** The top card with the cards below it and the buttons (US-ENT-12). */
function Cards(props: {
  deck: ReturnType<typeof useDeck>;
  front: Front;
  large: boolean;
  refusal: ReturnType<typeof useRefusal>;
}) {
  const { deck, front, large, refusal } = props;
  return (
    <div className={stackColumn(large)}>
      <Stack dense fill>
        <CardStack
          front={front}
          enterFrom={deck.enterFrom}
          titleRef={deck.title}
          onSwipe={deck.fly}
          onExited={deck.exited}
          large={large}
          refusal={refusal}
        />
        {refusal.refusal !== null ? (
          // "Weiter" alone while the refusal lies on the card, so nothing decides the covered card.
          <RefusalRow state={refusal} />
        ) : (
          <>
            <p className="sr-only">{t("deck.hint")}</p>
            <Actions onDecide={deck.decide} />
          </>
        )}
      </Stack>
    </div>
  );
}

/**
 * The stack of suggestions (US-ENT-01, US-ENT-12): one card on top and the arrow keys while the stack has the focus
 * (US-ENT-10). A decision moves on at once and is written behind it; nothing lies over the next card, there is no undo, and
 * on a phone the page does not scroll.
 */
export function DeckView(
  props: StackSource & {
    /** The calm gesture note above the stack while it is due (US-ENT-01, US-ONB-07); `null` or absent: no note. */
    note?: ReactNode;
    /** A decision of this view was saved: the note counts as dismissed (US-ENT-01). */
    onDecided?: () => void;
  },
) {
  const { store, state } = useStack(props);
  const deck = useDeck(store, state);
  const { front } = deck;
  useOnDecided(state.confirmed, props.onDecided);
  // Kept current, as the decision row is: a text size set while the stack is open lays it out again (issue 2622, US-QS-32).
  const large = useLargeText();
  const fit = useFitScreen<HTMLDivElement>();
  // A refused write lies on the card as its own card until the keeper passes it (US-ENT-12).
  const refusal = useRefusal(
    state.error === null ? null : { id: state.refusals, text: state.error },
    store.dismissError,
  );
  // The arrows pass the refusal while it lies on the card, and decide the card otherwise.
  const onKeyDown = useDeckKeys(
    front === null ? undefined : refusal.refusal !== null ? refusal.fly : deck.fly,
  );
  return (
    <Stack dense fill>
      {state.zoneFilter !== null && (front !== null || state.empty === null) && (
        <ZoneNotice filter={state.zoneFilter} />
      )}
      {/* The note stands above the stack, not in it: the keys act on the card and its buttons, never on the note's close icon. */}
      {front !== null && props.note}
      <div ref={fit} className="group/fit contents" onKeyDown={onKeyDown}>
        <RequestState
          status={statusOf(state, front)}
          onRetry={store.refill}
          skeleton={<DiscoverPageSkeleton label={t("page.loading")} />}
          {...(state.loadError === null ? {} : { errorText: refusalText(state.loadError) })}
        >
          {front === null ? (
            state.empty && (
              <DeckEmpty empty={state.empty} filter={state.zoneFilter} titleRef={deck.title} />
            )
          ) : (
            <Cards deck={deck} front={front} large={large} refusal={refusal} />
          )}
        </RequestState>
        {/* With no card to lie on, the error of the last decision stands under what is shown (F-0231). */}
        {front === null && state.error !== null && (
          <Banner key={state.refusals} {...REFUSAL} variant="error">
            {state.error}
          </Banner>
        )}
      </div>
    </Stack>
  );
}
