import { useMemo, useState } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import type { FriendCard as Card } from "@pflanzendex/core";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { friendsPageAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { namedSpecies, nameInText, writtenName } from "@/shared/species-name/species-name";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { createKey, useWriteAction } from "../../../../../../shared/data";
import { addToWishlist } from "../../../../../api/friends-api";
import { FriendSpeciesRow } from "../friend-species-row/friend-species-row";
import { sharedFieldsText } from "../../../../../parts/shared-fields/shared-fields";
import table from "../../../../../social.de.json";

const tx = texts(table);

type Filter = "all" | "lack" | "both";
const FILTERS = [
  { value: "all", label: tx("friendCollection.filterAll") },
  { value: "lack", label: tx("friendCollection.filterLack") },
  { value: "both", label: tx("friendCollection.filterBoth") },
] as const;

const visible = (cards: readonly Card[], filter: Filter) =>
  filter === "all" ? cards : cards.filter((c) => c.iHave === (filter === "both"));

/** The key a card has before a repeat is numbered: its scientific name, else its German name and its date (US-SOZ-07). */
const baseKey = (card: Card) => card.speciesLatin ?? `${card.speciesGerman}-${card.firstCaught}`;

/** The unique key of each card of the list: a base key that an earlier card has gets "#2", "#3" … (US-SOZ-07). */
function cardKeys(cards: readonly Card[]): Map<Card, string> {
  const used = new Set<string>();
  const keys = new Map<Card, string>();
  for (const card of cards) {
    const base = baseKey(card);
    let key = base;
    for (let n = 2; used.has(key); n += 1) key = `${base}#${n}`;
    used.add(key);
    keys.set(card, key);
  }
  return keys;
}

/**
 * The cards the filter shows, and the key of each card (US-SOZ-07). The keys are numbered over the whole list, not over the
 * filtered rows, so two plants of one unknown species keep apart and a card keeps its key when the filter changes.
 */
function useShownCards(cards: readonly Card[], filter: Filter) {
  const keys = useMemo(() => cardKeys(cards), [cards]);
  const shown = visible(cards, filter);
  // The walk of the species page (US-QS-34): each species with a page once, in the shown order.
  const order = [...new Set(shown.flatMap((c) => (c.speciesId === null ? [] : [c.speciesId])))];
  return { shown, order, cardKey: (card: Card) => keys.get(card) ?? baseKey(card) };
}

/**
 * One line naming the friend and only what the friend shares (US-QS-32, F-0265); a long name wraps with the line. None while
 * nothing is shared.
 */
function SharedLine(props: { name: string; total: number }) {
  return props.total > 0 ? (
    <p className="text-sm text-muted-foreground">
      {tx("friendCollection.sharedLine", { name: props.name, fields: sharedFieldsText() })}
    </p>
  ) : null;
}

/** What to do next in every state (P-09). */
function Next(props: { total: number; shown: number; filter: Filter; name: string }) {
  if (props.total === 0)
    return (
      <EmptySection
        text={tx("friendCollection.none", { name: props.name })}
        action={{ label: tx("friendCollection.share"), href: friendsPageAddress("sharing") }}
      />
    );
  if (props.shown === 0)
    return (
      <EmptySection
        text={
          props.filter === "lack"
            ? tx("friendCollection.allShared")
            : tx("friendCollection.noCommon")
        }
      />
    );
  return null;
}

/** The species of a card as sentences name it: none where its scientific name is unknown (P-08). */
const speciesOf = (card: Card) => namedSpecies(card.speciesLatin, card.speciesGerman) ?? [];

/** The message of a wish: the species of the card by its written name, "German (scientific)" (SG-TYPE-08). */
function wishAdded(card: Card): string {
  const named = namedSpecies(card.speciesLatin, card.speciesGerman);
  return tx("friendCollection.wishAdded", { name: named ? writtenName(named) : "" });
}

/** The outcome of a wish that is put on the wishlist (US-SOZ-07): what changed, or the refusal (P-10). */
function WishNotice(props: {
  message: string | null;
  /** The cards of the list: their species are the names that the message can carry. */
  cards: readonly Card[];
  error: { code: string; dismiss?: (() => void) | undefined } | null;
}) {
  return (
    <>
      {props.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {nameInText(props.message, props.cards.flatMap(speciesOf))}
        </p>
      )}
      {props.error && (
        <Banner variant="error" onDismiss={props.error.dismiss}>
          {errorText(props.error.code)}
        </Banner>
      )}
    </>
  );
}

/**
 * The species of one friend's collection (US-SOZ-07, US-QS-32): the line naming the friend and what is shared, the filters
 * "Alle", "Fehlen dir" and "Hast du auch", the empty states and one group of rows; a species that is missing goes to the
 * wishlist (US-SOZ-07).
 */
export function FriendCards(props: {
  name: string;
  friendId: string;
  cards: readonly Card[];
  api: string;
  token: () => Promise<string | undefined>;
}) {
  const wish = useWriteAction(props.token, () => undefined);
  const [filter, setFilter] = useState<Filter>("all");
  const { shown, order, cardKey } = useShownCards(props.cards, filter);
  const size = useRowPageSize();
  const access = { api: props.api, token: props.token };
  return (
    <Stack>
      <SharedLine name={props.name} total={props.cards.length} />
      <SegmentedControl
        label={tx("friendCollection.filterLabel")}
        options={FILTERS}
        value={filter}
        onChange={setFilter}
      />
      <WishNotice message={wish.message} cards={props.cards} error={wish.error} />
      <Next total={props.cards.length} shown={shown.length} filter={filter} name={props.name} />
      {shown.length > 0 && (
        <ScrollEntries
          items={shown}
          pageSize={size}
          label={tx("friendCollection.list", { name: props.name })}
          resetKey={filter}
          getKey={cardKey}
          listClassName={OBJECT_GROUP}
          renderItem={(c) => (
            <FriendSpeciesRow
              card={c}
              order={order}
              friendId={props.friendId}
              access={access}
              busy={wish.running}
              onWish={(card) =>
                void wish.run(
                  (t, opts) => addToWishlist(props.api, t, card.speciesLatin ?? "", opts),
                  wishAdded(card),
                  // A create (a wish is added from a friend's card): the operation only, the species is the body (US-QS-03).
                  createKey("wish", "add"),
                )
              }
            />
          )}
        />
      )}
    </Stack>
  );
}
