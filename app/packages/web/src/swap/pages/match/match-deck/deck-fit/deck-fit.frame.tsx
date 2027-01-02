import type { MatchCard } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { PhoneFrame } from "@/shared/testing/story-frame/story-frame";
import { MatchDeck } from "../match-deck";

// The match deck in the frame of the page, for the stories that judge its boxes in the browser (US-QS-15, US-TAU-01): the info
// button (`deck-help`) and the card with the row of decision buttons (`deck-fit`) stand in the same frame, as in the app.

/** The friend who gives the offer of `CARD`. */
export const OWNER = "Ben";

/** An offer of a friend: a short card, as the deck shows it. */
export const CARD: MatchCard = {
  ownerId: "u1",
  ownerName: OWNER,
  offerId: "o1",
  specimenId: "s1",
  type: "cutting",
  mode: "swap",
  wish: "Ein Ableger",
  note: "Gut bewurzelt",
  offeredAt: "2026-10-08T10:00:00.000Z",
  photosShared: false,
  specimenName: "Ableger",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  health: { treatmentOpen: false, lastTreated: null },
  phase: "dormancy",
  lack: true,
  onWishlist: true,
  requested: false,
  reasons: [{ kind: "wishlist", species: "Aloe vera", reasoning: null }],
  imageUrl: null,
  imageSourceUrl: null,
};
const SECOND: MatchCard = { ...CARD, offerId: "o2", specimenId: "s2" };
/** An offer whose German name is one long word, as a word of 11 letters ("Kammmarante", F-0283): the widest word of the card. */
export const LONG_WORD = "Kammmarante";
const LONG: MatchCard = {
  ...CARD,
  speciesGerman: LONG_WORD,
  speciesLatin: "Ctenanthe setosa",
  ownerName: "Annemarie",
};

/** The highest card front of a match: two long names, the friend, the reason and two facts, with a picture and its credit. */
const LONGEST: MatchCard = {
  ...CARD,
  speciesGerman: "Mexikanische Zwerg-Palmlilie Rotblatt Sorten Xl",
  speciesLatin: "Philodendron hederaceum var. oxycardium",
  mode: "give_away",
  reasons: [
    {
      kind: "both_ways",
      giverName: OWNER,
      offerId: "o3",
      specimenId: "s3",
      speciesLatin: "Aloe vera",
      speciesGerman: "Echte Aloe",
    },
  ],
  health: { treatmentOpen: true, lastTreated: null },
  imageUrl:
    "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'/%3E",
  imageSourceUrl: "https://de.wikipedia.org/wiki/Aloe_vera",
};
/** The card that comes after the highest one: as high, with other names. */
const LONGEST_NEXT: MatchCard = {
  ...LONGEST,
  offerId: "o4",
  specimenId: "s4",
  speciesGerman: "Kleine Gummibaum-Feige Variegata Tricolor Sorte",
  speciesLatin: "Euphorbia pulcherrima subsp. pulcherrima",
};
/** The top bar with the title of the app on a phone, which this frame does not build. */
const TOP_BAR = "h-[45px]";
/** The room the gesture note of the app takes above the stack: 141 px, 46 px in a window of at most 780 px (US-ONB-07). */
const NOTE = "h-[141px] [@media(max-height:780px)]:h-[46px]";

const never = <T,>() => new Promise<T>(() => undefined);

/** A Yes that is written at once. */
const answered = () =>
  Promise.resolve({ ok: true as const, value: { outcome: "requested" as const } } as never);
/** A Yes that the server refuses, so the refusal card lies on the card. */
const refused = () =>
  Promise.resolve({
    ok: false as const,
    error: { code: "system.unexpected", message: "x" },
  } as never);
/** A No or a Later that is stored at once. */
const stored = () =>
  Promise.resolve({ ok: true as const, value: { answeredOn: "2026-10-09" } } as never);

/** The root text size of 200 % while a story runs, set before the deck mounts and put back afterwards (`beforeEach` of a story). */
export function atLargeText() {
  const root = document.documentElement;
  root.style.setProperty("font-size", "200%", "important");
  return () => root.style.removeProperty("font-size");
}

export interface FramedDeckProps {
  /** The card with the long word in front. */
  long?: boolean;
  /** One card only (the last of a round). */
  single?: boolean;
  /** Every answer is saved at once. */
  answers?: boolean;
  /** A Yes is refused by the server. */
  refuse?: boolean;
  /** The highest card front. */
  longest?: boolean;
  /** The room of the gesture note above the stack. */
  note?: boolean;
  /** The room of the bars of the app above and below the deck. */
  app?: boolean;
  width?: number;
}

/**
 * The deck with two cards in the frame of the page, as `MatchPage` builds it; no answer arrives unless `answers` or `refuse`
 * is set. The bar with the title is not here: below 768 px the header of the page is in the bar, so the counter row is the
 * first line of the frame, as in the app. `app` leaves the room of that bar and of the tab bar.
 */
export function FramedDeck(props: FramedDeckProps) {
  const front = props.longest === true ? LONGEST : props.long === true ? LONG : CARD;
  const next = props.longest === true ? LONGEST_NEXT : SECOND;
  const yes = props.refuse === true ? refused : props.answers === true ? answered : never;
  const bar = <div aria-hidden="true" className={TOP_BAR} />;
  return (
    <PhoneFrame app={props.app} width={props.width} top={props.app === true ? bar : undefined}>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Stack fill>
          <MatchDeck
            cards={props.single === true ? [front] : [front, next]}
            entries={[]}
            note={props.note === true ? <div aria-hidden="true" className={NOTE} /> : undefined}
            onYes={yes}
            onAnswer={props.answers === true ? stored : never}
            onUndo={never}
            onUndoYes={never}
          />
        </Stack>
      </section>
    </PhoneFrame>
  );
}
