import { useState, type ReactNode } from "react";
import type { Suggestion, SuggestionPage } from "@pflanzendex/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { createQueryClient } from "@/shared/data";
import { DeckView } from "../deck-view";

// The Entdecken stack in the frame of the page, for the story that judges the result line in the browser (US-ENT-04, US-QS-15,
// F-0231): the card, the line over it and the row of decision buttons stand in the same frame as in the app.

/** A suggestion of the deck: a short card, as the deck shows it. */
const suggestion = (species: string, germanName: string | null): Suggestion => ({
  species,
  germanName,
  summary: "Ein Text.",
  summaryLanguage: "de",
  family: null,
  lightZone: 3,
  difficulty: 1,
  imageUrl: null,
  sourceUrl: null,
  attributes: {
    humidity: null,
    minTemperature: null,
    toxicToPets: null,
    growthSize: null,
    lightDescription: null,
  },
  reasons: ["Diese Art hast du noch nicht gefangen."],
  exploration: false,
});

const SPECIES = ["Zamioculcas zamiifolia", "Aloe vera", "Hoya carnosa"] as const;

/** An empty 4:3 drawing as the picture of a card, and the page it is credited to. */
const PICTURE =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'/%3E";
const SOURCE = "https://de.wikipedia.org/wiki/Aloe_vera";

/** The bars of the app on a phone of 360 px, which this frame does not build: the page title with the tabs, and the tab bar. */
const ABOVE_DECK = "h-36";
const TAB_BAR = "58px";

type Names = readonly [string, string, string];

/** The three cards of the stack: the names of the story, or the default of a scientific name, a short German one and another scientific name. */
function pageOf(names?: Names, longest?: boolean): SuggestionPage {
  const german = names ?? [null, "Echte Aloe", null];
  // Both facts unknown make two rows of chips, and a picture brings its credit line: the highest card front.
  const highest = { lightZone: null, difficulty: null, imageUrl: PICTURE, sourceUrl: SOURCE };
  return {
    empty: null,
    zoneFilter: null,
    more: true,
    suggestions: SPECIES.map((species, i) => ({
      ...suggestion(species, german[i] ?? null),
      ...(longest === true ? highest : {}),
    })),
  };
}

/** The server of the frame: the cards to read, a saved decision and a taken-back one. */
export function serveDeck(names?: Names, longest?: boolean): () => void {
  const answers: Record<string, unknown> = {
    "/discover/suggestions": pageOf(names, longest),
    "/discover/decisions": { decision: "yes", saved: true },
    "/discover/decisions/undo": { undone: true },
  };
  const real = globalThis.fetch;
  globalThis.fetch = (input) =>
    Promise.resolve(new Response(JSON.stringify(answers[new URL(String(input)).pathname] ?? {})));
  return () => void (globalThis.fetch = real);
}

const token = () => Promise.resolve("story-token");

/** German names of 33 to 34 characters (issue 2769 item 3); the three have nearly the same length, so the cards wrap alike. */
export const NAMES_33 = [
  "Echte Aloe Barbados Riesen-Sorten",
  "Gummibaum-Feige Tricolor Variegata",
  "Grünlilie Bonnie Gestreifte Formen",
] as const;

/** German names of 47 characters, the longest the check asks for (issue 2769 item 3: 33 to 48 characters). */
export const NAMES_47 = [
  "Mexikanische Zwerg-Palmlilie Rotblatt Sorten Xl",
  "Kleine Gummibaum-Feige Variegata Tricolor Sorte",
  "Hängende Wachsblume Compacta Variegata Weiß Rot",
] as const;

/**
 * The page frame of the phone, as `AppShell` builds it (US-QS-32, DS-58): the shell and `main` with its padding. The page
 * flows in it and scrolls as one view under the bars. `width` is the width of the phone the story shows (360 or 393 px): the
 * frame has it whatever the window is, so a run that does not apply the viewport of the story (the conformance opens every story
 * in a window of 360 px) lays the deck out at the width the story names. The widths stay below the first breakpoint (`md`,
 * 768 px), so the layout at that width in a narrower window is the one of a window of that width.
 */
function PageFrame(props: {
  children: ReactNode;
  width?: number | undefined;
  app?: boolean | undefined;
}) {
  const style: Record<string, string | number> = {};
  if (props.width !== undefined) style.width = props.width;
  if (props.app === true) style["--bar-height"] = TAB_BAR;
  return (
    <div
      data-page-frame=""
      style={style}
      className="mx-auto flex min-h-dvh w-full max-w-480 flex-col overflow-x-clip bg-background text-foreground lg:flex-row"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="flex-1 px-4 pb-4 pt-4 md:px-6 md:pb-6 md:pt-6 xl:px-10 tall-window:pb-[var(--bar-reserve,calc(5rem+env(safe-area-inset-bottom)))]">
          <div className="mx-auto w-full max-w-180">
            <div className="flex min-w-0 flex-col">
              {props.app === true && <div aria-hidden="true" className={ABOVE_DECK} />}
              <section className="flex min-w-0 flex-col">{props.children}</section>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * The stack of three cards in the frame of the page; a decision is saved at once and can be taken back (the server is the one
 * `serveDeck` sets before the story mounts). It stands in a router, because "Mehr" of a card pushes a page (US-QS-32), and has
 * a cache of its own, so no story sees the stack of another. `app` leaves the room of the bars of the app above and below it.
 */
export function FramedDeck(props: {
  names?: Names;
  width?: number;
  /** The highest card front (`serveDeck`). */
  longest?: boolean;
  app?: boolean;
}) {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/discover?view=suggestions"]}>
        <PageFrame width={props.width} app={props.app}>
          <DeckView api="http://fixtures.invalid" token={token} />
        </PageFrame>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
