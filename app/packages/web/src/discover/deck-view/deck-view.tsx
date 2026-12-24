import type { SuggestionDeck } from "@pflanzendex/core";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { proposeAddress } from "@/shared/patterns/navigation/navigation/navigation";
import type { SwipeDirection } from "@/shared/patterns/elements/swipe-card/swipe-gesture";
import table from "../discover.de.json";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { useDecisions, type Decision, type OnDecide, type OnUndo } from "./use-decisions";
import { firstCard, useDeckPosition } from "./use-deck-position";
import { useFrontCard } from "./deck-memory";
import { useDeckKeys } from "./use-deck-keys";
import { Actions, DeckEmpty, DeckEnd, zoneName } from "./deck-states/deck-states";
import { DecisionLine } from "./decision-line/decision-line";
import { Stack as CardStack } from "./deck-stack/deck-stack";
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

/**
 * The zone a deck with cards is filtered to and, if the catalog has fewer species of it than the buffer, one plain line that
 * says how many are left and the link to propose a species with the zone prefilled (US-ENT-07, P-09). Not amber: nothing is
 * wrong, and the link is the one action (SG-COLOR-04, SG-COPY-05). A deck without a card has its own empty state instead.
 */
function ZoneNotice(props: { filter: NonNullable<SuggestionDeck["zoneFilter"]> }) {
  const { filter } = props;
  const { shortfall } = filter;
  return (
    <Stack dense align="start">
      <TextPair>
        <p className="m-0 font-semibold">{t("deck.zone.title", { name: zoneName(filter) })}</p>
        {shortfall !== null && (
          <p className="m-0 text-sm text-muted-foreground">{shortfall.text}</p>
        )}
      </TextPair>
      {shortfall !== null && (
        <Button asChild variant="tinted" size="touch">
          <Link to={proposeAddress(filter.zone)}>{t("deck.propose")}</Link>
        </Button>
      )}
    </Stack>
  );
}

/**
 * The column of the deck: at the normal size it keeps the height of one card and the card fills the free height, so the
 * deck fits one screen; at large text it takes its own height and the page scrolls (US-QS-32, SG-TYPE-04).
 */
const deckColumn = (large: boolean) =>
  cn("flex min-w-0 flex-col", !large && "min-h-[21rem] flex-1");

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
    return <DeckEmpty empty={deck.empty} filter={deck.zoneFilter} titleRef={endTitle} />;
  if (current === undefined)
    return (
      // The keys of the deck act where the deck has the focus: here Backspace for "Rückgängig" (US-ENT-10). The result of
      // the last card stands under the end card, in the line that keeps its "Rückgängig" (F-0231); no card is there to lie on.
      <div className="contents" onKeyDown={onKeyDown}>
        <DeckEnd saved={saved} error={error} titleRef={endTitle} onNewDeck={props.onNewDeck} />
        <DecisionLine result={result} onUndo={takeBack} />
      </div>
    );
  return (
    <>
      {/* The note stands above the column, not in it: the keys of the deck act on the card and its buttons, never on the note's close icon. */}
      {props.note}
      {/* The card and its buttons share the keys of the deck (US-ENT-10). */}
      <div className={deckColumn(large)} onKeyDown={onKeyDown}>
        <Stack dense fill>
          <CardStack
            deck={deck}
            position={position}
            exit={exit}
            returned={returned}
            frontTitle={frontTitle}
            onSwipe={fly}
            onExited={(d) => void decide(current, DECISION[d])}
            onMore={onLeave && (() => onLeave(current.species))}
            large={large}
            line={<DecisionLine result={result} onUndo={takeBack} over />}
          />
          <p className="sr-only">{t("deck.hint")}</p>
          <Actions
            onDecide={(d) => fly(FLIGHT[d])}
            notice={error !== null ? <Banner variant="error">{error}</Banner> : null}
          />
        </Stack>
      </div>
    </>
  );
}

export function DeckView(props: DeckProps) {
  const filter = props.deck.zoneFilter;
  return (
    <Stack dense fill>
      {filter !== null && props.deck.empty === null && <ZoneNotice filter={filter} />}
      <Cards {...props} />
    </Stack>
  );
}
