import type { CSSProperties, ReactNode } from "react";
import type { MatchCard } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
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

/** The highest card front of a match: a long name, the friend, the reason and two facts, with a picture and its credit. */
const LONGEST: MatchCard = {
  ...CARD,
  speciesGerman: "Mexikanische Zwerg-Palmlilie Rotblatt Sorten Xl",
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
/** The bars of the app on a phone, which this frame does not build: the top bar with the title, and the tab bar. */
const TOP_BAR = "h-[45px]";
const TAB_BAR = "58px";

const never = <T,>() => new Promise<T>(() => undefined);

/** A Yes that is written at once, and an undo that the server refuses (US-TAU-02, issue 3002). */
const answered = () =>
  Promise.resolve({ ok: true as const, value: { outcome: "requested" as const } } as never);
const refused = () =>
  Promise.resolve({
    ok: false as const,
    error: { code: "swap.not_found", message: "x" },
  } as never);

/** The root text size of 200 % while a story runs, set before the deck mounts and put back afterwards (`beforeEach` of a story). */
export function atLargeText() {
  const root = document.documentElement;
  root.style.setProperty("font-size", "200%", "important");
  return () => root.style.removeProperty("font-size");
}

/**
 * The page frame of the phone, as `AppShell` and `MatchPage` build it (US-QS-32, DS-58): the shell, `main` with its padding and
 * the section of the deck. The page flows in it and scrolls as one view. The bar with the title is not here: below 768 px the
 * header of the page is in the bar, so the counter row is the first line of the frame, as in the app. `app` leaves the room of
 * that bar and of the tab bar.
 */
function PageFrame(props: { children: ReactNode; app?: boolean | undefined }) {
  return (
    <div
      style={props.app === true ? ({ "--bar-height": TAB_BAR } as CSSProperties) : undefined}
      className="mx-auto flex min-h-dvh w-full max-w-480 flex-col overflow-x-clip bg-background text-foreground lg:flex-row"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        {props.app === true && <div aria-hidden="true" className={TOP_BAR} />}
        <main className="flex-1 px-4 pb-4 pt-4 md:px-6 md:pb-6 md:pt-6 xl:px-10 tall-window:pb-[var(--bar-reserve,calc(5rem+env(safe-area-inset-bottom)))]">
          <div className="mx-auto w-full max-w-180">
            <div className="flex min-w-0 flex-col">
              <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                <Stack fill>{props.children}</Stack>
              </section>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

/** A No or a Later that is stored at once. */
const stored = () =>
  Promise.resolve({ ok: true as const, value: { answeredOn: "2026-10-09" } } as never);

/**
 * The deck with two cards in the frame of the page; no answer arrives unless `answers` is set (or the undo is refused). `long`
 * puts the card with the long word in front, `single` shows one card only (the last of a round), `longest` the highest card
 * front with the bars of the app around the deck.
 */
export function FramedDeck(props: {
  long?: boolean;
  single?: boolean;
  answers?: boolean;
  undoFails?: boolean;
  longest?: boolean;
}) {
  const front = props.longest === true ? LONGEST : props.long === true ? LONG : CARD;
  const yes = props.answers === true || props.undoFails === true;
  return (
    <PageFrame app={props.longest}>
      <MatchDeck
        cards={props.single === true ? [front] : [front, SECOND]}
        entries={[]}
        onYes={yes ? answered : never}
        onAnswer={props.answers === true ? stored : never}
        onUndo={never}
        onUndoYes={props.undoFails === true ? refused : never}
      />
    </PageFrame>
  );
}
