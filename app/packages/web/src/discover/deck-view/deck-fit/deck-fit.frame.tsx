import type { ReactNode } from "react";
import type { Suggestion, SuggestionDeck } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { DeckView } from "../deck-view";

// The Entdecken deck in the frame of the page, for the story that judges the result line in the browser (US-ENT-04, US-QS-15,
// F-0231): the card, the line under it and the row of decision buttons stand in the same frame as in the app.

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

/** The deck of three cards: the names of the story, or the default of a scientific name, a short German one and another scientific name. */
function deckOf(names?: readonly [string, string, string]): SuggestionDeck {
  return {
    deck: 1,
    empty: null,
    zoneFilter: null,
    suggestions: names
      ? SPECIES.map((species, i) => suggestion(species, names[i] ?? null))
      : [
          suggestion(SPECIES[0], null),
          suggestion(SPECIES[1], "Echte Aloe"),
          suggestion(SPECIES[2], null),
        ],
  };
}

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
function PageFrame(props: { children: ReactNode; width?: number | undefined }) {
  return (
    <div
      data-page-frame=""
      style={props.width === undefined ? undefined : { width: props.width }}
      className="mx-auto flex min-h-dvh w-full max-w-480 flex-col overflow-x-clip bg-background text-foreground md:flex-row"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="flex-1 px-4 pb-4 pt-4 md:px-6 md:pb-6 md:pt-6 xl:px-10 tall-window:pb-[var(--bar-reserve,calc(4rem+env(safe-area-inset-bottom)))]">
          <div className="mx-auto w-full max-w-180">
            <div className="flex min-w-0 flex-col">
              <section className="flex min-w-0 flex-col">{props.children}</section>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * The deck of three cards in the frame of the page; a decision is saved at once and can be taken back. It stands in a router,
 * because "Mehr" of a card pushes a page (US-QS-32).
 */
export function FramedDeck(props: { names?: readonly [string, string, string]; width?: number }) {
  return (
    <MemoryRouter initialEntries={["/discover?view=suggestions"]}>
      <PageFrame width={props.width}>
        <DeckView
          deck={deckOf(props.names)}
          onDecide={async (_species, decision) => ({
            ok: true as const,
            value: { decision, saved: true },
          })}
          onUndo={async () => ({ ok: true as const, value: { undone: true } })}
          onNewDeck={() => undefined}
        />
      </PageFrame>
    </MemoryRouter>
  );
}
