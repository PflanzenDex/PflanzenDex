import type { ReactNode } from "react";
import type { Suggestion, SuggestionDeck } from "@pflanzendex/core";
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

const DECK: SuggestionDeck = {
  deck: 1,
  empty: null,
  zoneFilter: null,
  suggestions: [
    suggestion("Zamioculcas zamiifolia", null),
    suggestion("Aloe vera", "Echte Aloe"),
    suggestion("Hoya carnosa", null),
  ],
};

/**
 * The page frame of the phone, as `AppShell` builds it (US-QS-15, DS-61): the shell, `main` with its padding and the one-screen
 * frame (`data-fit-screen`, `data-fit-fill`). The rules that give the frame its box are in `tokens.css` and match on this
 * structure.
 */
function PageFrame(props: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-480 flex-col overflow-x-clip bg-background text-foreground md:flex-row">
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="flex-1 px-4 pb-4 pt-4 md:px-6 md:pb-6 md:pt-6 xl:px-10 tall-window:pb-[var(--bar-reserve,calc(4rem+env(safe-area-inset-bottom)))]">
          <div className="mx-auto w-full max-w-180">
            <div data-fit-screen="" data-fit-fill="" className="flex min-h-0 min-w-0 flex-col">
              <section className="flex min-h-0 min-w-0 flex-1 flex-col">{props.children}</section>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

/** The deck of three cards in the frame of the page; a decision is saved at once and can be taken back. */
export function FramedDeck() {
  return (
    <PageFrame>
      <DeckView
        deck={DECK}
        onDecide={async (_species, decision) => ({
          ok: true as const,
          value: { decision, saved: true },
        })}
        onUndo={async () => ({ ok: true as const, value: { undone: true } })}
        onNewDeck={() => undefined}
      />
    </PageFrame>
  );
}
