import type { SuggestionDeck } from "@pflanzendex/core";
import { useState, type ReactNode } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { CATALOG_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import table from "../discover.de.json";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { useDecisions, type Decision, type OnDecide, type OnUndo } from "./use-decisions";
import { firstCard, useDeckPosition } from "./use-deck-position";
import { useFrontCard } from "./deck-memory";
import { useDeckKeys } from "./use-deck-keys";
import { Actions, DeckEmpty, DeckEnd } from "./deck-states/deck-states";
import { DecisionLine } from "./decision-line/decision-line";
import { Stack } from "./deck-stack/deck-stack";
import { useLargeText } from "@/shared/patterns/display/card/card-picture/use-large-text";

const t = texts(table);

/** A button flies the card the way its swipe would, so a button and a gesture give the same result (US-ENT-01). */
const FLIGHT: Record<Decision, SwipeDirection> = { no: "left", yes: "right", later: "up" };
/** A flight decides: a vertical drag is Later in either direction. */
const DECISION: Record<SwipeDirection, Decision> = {
  left: "no",
  right: "yes",
  up: "later",
  down: "later",
};

/** The zone the deck is filtered to and, if the catalog does not suffice for it, what to do next (US-ENT-07, P-09). */
function ZoneNotice(props: {
  filter: NonNullable<SuggestionDeck["zoneFilter"]>;
  /** The empty state below already offers the proposal. */
  offerProposal: boolean;
}) {
  const { filter, offerProposal } = props;
  const { shortfall } = filter;
  return (
    <div className="grid gap-2">
      <p className="m-0 font-semibold">
        {t("deck.zone.title", {
          name: filter.name ?? t("deck.zone.fallback", { zone: filter.zone }),
        })}
      </p>
      {shortfall !== null && (
        <Banner variant="warning">
          <p className="m-0">{shortfall.text}</p>
          <p className="m-0">{shortfall.nextAction}</p>
          {offerProposal && (
            <Button asChild variant="tinted" size="touch" className="mt-2">
              <a href={CATALOG_ADDRESS}>{t("deck.propose")}</a>
            </Button>
          )}
        </Banner>
      )}
    </div>
  );
}

/**
 * The column of the deck: at the normal size it keeps the height of one card and the card fills the free height, so the
 * deck fits one screen; at large text it takes its own height and the page scrolls (US-QS-32, SG-TYPE-04).
 */
const deckColumn = (large: boolean) =>
  cn("flex min-w-0 flex-col gap-2", !large && "min-h-[21rem] flex-1");

/** What the deck of cards needs from its page. */
interface DeckProps {
  deck: SuggestionDeck;
  /** Writes "Wünschen" or "Kein Interesse" (US-ENT-04); the card moves on only after it is saved, so nothing is lost silently (P-10). */
  onDecide: OnDecide;
  /** Takes the last Yes or No back (US-ENT-04); the card returns to the deck once it is taken back. */
  onUndo: OnUndo;
  onNewDeck: () => void;
  /** True for a deck the keeper asked for ("Neuer Stapel"): the button that had the focus is gone, so the focus moves here (SC 2.4.3). */
  takeFocus?: boolean;
  /** The calm gesture note above the stack while it is due (US-ENT-01, US-ONB-07); `null` or absent: no note. */
  note?: ReactNode;
  /** A card was decided by swipe, button or key: the note counts as dismissed (US-ENT-01). */
  onDecided?: () => void;
  /** The deck starts at the card of this species: the card a keeper returns to from the page of its details (US-QS-32). */
  startAt?: string;
  /** "Mehr" of the card in front is pressed, with its species: the page of the card replaces the deck below 1024 px (US-QS-32). */
  onLeave?: (species: string) => void;
  /** The signed-in account: the card in front is kept on this device under it (US-ENT-01). Absent: nothing is kept. */
  account?: string;
}

/**
 * One deck as a card stack, one card at a time, with the arrow keys and Backspace while the deck has the focus
 * (US-ENT-10); after the last card "Für heute durch" and "Neuer Stapel" (US-ENT-01). A Yes or No can be taken back with
 * "Rückgängig" (US-ENT-04).
 */
function Cards(props: DeckProps) {
  const { deck, takeFocus, onDecided, startAt, onLeave } = props;
  // Only the first render counts: the card to come back to, or the first card when it is gone from the deck.
  const [start] = useState(() => firstCard(deck.suggestions, startAt));
  const { position, moves, endTitle, frontTitle } = useDeckPosition(
    takeFocus === true,
    onDecided,
    start,
  );
  const { saved, error, result, canUndo, decide, exit, returned, fly, takeBack } = useDecisions(
    props.onDecide,
    props.onUndo,
    moves,
    deck.deck,
  );
  // Kept current, as the decision row is: a text size set while the deck is open lays the deck out again (issue 2622, US-QS-32).
  const large = useLargeText();
  const current = useFrontCard(deck, position, props.account);
  const onKeyDown = useDeckKeys({
    onFly: current === undefined ? undefined : fly,
    onUndo: canUndo ? takeBack : undefined,
  });
  if (deck.empty !== null)
    return (
      <DeckEmpty
        empty={deck.empty}
        compact={deck.zoneFilter?.shortfall != null}
        titleRef={endTitle}
      />
    );
  if (current === undefined)
    return (
      // The keys of the deck act where the deck has the focus: here Backspace for "Rückgängig" (US-ENT-10). The result of
      // the last card stands under the end card, in the line that keeps its "Rückgängig" (F-0231).
      <div className="contents" onKeyDown={onKeyDown}>
        <DeckEnd saved={saved} error={error} titleRef={endTitle} onNewDeck={props.onNewDeck} />
        <DecisionLine result={result} onUndo={takeBack} large={large} />
      </div>
    );
  return (
    <>
      {/* The note stands above the column, not in it: the keys of the deck act on the card and its buttons, never on the note's close icon. */}
      {props.note}
      {/* The card and its buttons share the keys of the deck (US-ENT-10). */}
      <div className={deckColumn(large)} onKeyDown={onKeyDown}>
        <Stack
          deck={deck}
          position={position}
          exit={exit}
          returned={returned}
          frontTitle={frontTitle}
          onSwipe={fly}
          onExited={(d) => void decide(current, DECISION[d])}
          onMore={onLeave && (() => onLeave(current.species))}
          large={large}
        />
        {error !== null && <Banner variant="error">{error}</Banner>}
        <DecisionLine result={result} onUndo={takeBack} large={large} />
        <p className="sr-only">{t("deck.hint")}</p>
        <Actions onDecide={(d) => fly(FLIGHT[d])} />
      </div>
    </>
  );
}

export function DeckView(props: DeckProps) {
  const filter = props.deck.zoneFilter;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      {filter !== null && <ZoneNotice filter={filter} offerProposal={props.deck.empty === null} />}
      <Cards {...props} />
    </div>
  );
}
