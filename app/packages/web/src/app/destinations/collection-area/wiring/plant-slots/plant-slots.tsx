import type { PlantSlots } from "@/collection";
import {
  PlantCare,
  PlantCareSkeleton,
  PlantCourse,
  PlantGrowth,
  PlantGrowthPage,
  PlantGrowthSkeleton,
  VariegationWarningGate,
} from "@/care";
import { GrowthSince } from "@/achievements";
import { WaterAction } from "@/monitoring";
import { SourceLink } from "@/pokedex";
import { ContextHint, prefetchHints } from "@/app/flows";
import type { QueryClient } from "@/shared/data";
import { SourceLinkContext } from "@/shared/patterns/elements/source-links/source-link-context";

type Token = () => Promise<string | undefined>;

/** The status of a plant, compared as a value (FR-QG-12): a cutting has no care phase. */
const PLANT_STATUS = "plant" as const;

/**
 * The parts of the plant layer that belong to other modules (US-QS-23): the growth trend, the history, its page and the care of
 * `care`, and the button "Gießen" of `monitoring`. The modules do not know each other, so the app hands them to the
 * `collection` as slots; each one is a lazy part that loads when its tab opens. The calm hint of the layer (US-ONB-07)
 * is the app's too: one request for the occasions that apply, its note at the place the layer gives it; the plants screen
 * starts that request when it shows (`hintPrefetch`, through the data layer's `client`), so the layer's first render holds
 * the note (issue 2384).
 */
export function plantSlots(api: string, token: Token, client: QueryClient): PlantSlots {
  return {
    hintPrefetch: (applicable) => void prefetchHints(client, api, token, applicable),
    hint: ({ applicable, children }) => (
      <ContextHint api={api} token={token} applicable={applicable}>
        {children}
      </ContextHint>
    ),
    growth: (card) => <PlantGrowth api={api} token={token} specimenId={card.id} />,
    // Not a lazy part and no request of its own: the figure comes with the card, so it stands at the first paint (DS-54).
    growthSince: (card) =>
      card.growthFigure ? <GrowthSince api={api} token={token} figure={card.growthFigure} /> : null,
    // The growth line keeps its place while its chunk loads (US-QS-32, issue 2318).
    growthFallback: (label) => <PlantGrowthSkeleton label={label} />,
    history: (card, ctx) => (
      <PlantCourse
        api={api}
        token={token}
        specimenId={card.id}
        variegated={card.variegated === true}
        onMeasure={ctx.measure}
      />
    ),
    // The warnings of a variegated plant above "Überblick" and "Verlauf" (US-VAR-08); the tabs ask only for such a plant.
    warning: (card, content) => (
      <SourceLinkContext.Provider value={SourceLink}>
        <VariegationWarningGate api={api} token={token} specimenId={card.id}>
          {content}
        </VariegationWarningGate>
      </SourceLinkContext.Provider>
    ),
    // The page "Verlauf" (`?page=verlauf`): the growth line, the curve and the readings; "Messen" of its empty state is the page's (US-QS-32).
    course: (card, ctx) => (
      <PlantGrowthPage api={api} token={token} specimenId={card.id} onMeasure={ctx.measure} />
    ),
    // The page of an archived plant shows the same measurements, photos and variegation events, read-only: no "Messen", no entry of its own (US-QS-32, US-VAR-07, issue 1912).
    archivedHistory: (entry) => (
      <PlantCourse api={api} token={token} specimenId={entry.id} archived />
    ),
    // A cutting has no care phase (FR-PHA-04): its tab leaves the section out instead of offering a step that cannot give one.
    care: (card) => (
      <PlantCare
        api={api}
        token={token}
        specimen={{ id: card.id, name: card.name }}
        phase={card.status === PLANT_STATUS}
      />
    ),
    // "Pflege" keeps the boxes of its sections while its chunk loads, so "Pflegeprofil" below does not jump (US-QS-14, issue 1646).
    careFallback: (label, card) => (
      <PlantCareSkeleton label={label} phase={card.status === PLANT_STATUS} />
    ),
    // "Gießen" turns into "Rückgängig" in its place; a refusal goes under the quick actions and "Zuletzt gegossen" into
    // "Überblick" (SG-FEED-05, issues 3069, 3110).
    water: (card, ctx) => (
      <WaterAction
        api={api}
        token={token}
        specimen={{ id: card.id, name: card.name }}
        resultHost={ctx.resultHost ?? null}
        lastHost={ctx.lastHost ?? null}
      />
    ),
  };
}
