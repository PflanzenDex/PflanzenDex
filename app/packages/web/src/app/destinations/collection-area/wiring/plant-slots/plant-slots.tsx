import type { PlantSlots } from "@/collection";
import {
  PlantCare,
  PlantCourse,
  PlantGrowth,
  PlantGrowthPage,
  PlantGrowthSkeleton,
  PlantHistory,
} from "@/care";
import { WaterAction } from "@/monitoring";
import { ContextHint, prefetchHints } from "@/app/flows";
import type { QueryClient } from "@/shared/data";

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
    // A plant without a measurement reserves one line for its growth line, one with a measurement the longest reading
    // (US-QS-23, US-QS-32): the card knows it before the request, so the first note under "Messen" fits the overview.
    growth: (card) => (
      <PlantGrowth
        api={api}
        token={token}
        specimenId={card.id}
        measured={card.lastMeasurement !== null}
      />
    ),
    // The growth line keeps the height of its loaded line while its chunk loads (US-QS-32, issue 2318).
    growthFallback: (label, card) => (
      <PlantGrowthSkeleton label={label} measured={card.lastMeasurement !== null} />
    ),
    history: (card, ctx) => (
      <PlantCourse api={api} token={token} specimenId={card.id} onMeasure={ctx.measure} />
    ),
    // The page "Verlauf" (`?page=verlauf`): the growth line, the curve and the readings; "Messen" of its empty state is the page's (US-QS-32).
    course: (card, ctx) => (
      <PlantGrowthPage api={api} token={token} specimenId={card.id} onMeasure={ctx.measure} />
    ),
    // The page of an archived plant shows the same measurements and photos, read-only: no "Messen", no entry of its own (US-QS-32, issue 1912).
    archivedHistory: (entry) => <PlantHistory api={api} token={token} specimenId={entry.id} />,
    // A cutting has no care phase (FR-PHA-04): its tab leaves the section out instead of offering a step that cannot give one.
    care: (card) => (
      <PlantCare
        api={api}
        token={token}
        specimen={{ id: card.id, name: card.name }}
        phase={card.status === PLANT_STATUS}
      />
    ),
    // The result of "Gießen" takes the place of a line of the overview, so no button moves (SG-FEED-05, issue 2462).
    water: (card, ctx) => (
      <WaterAction
        api={api}
        token={token}
        specimen={{ id: card.id, name: card.name }}
        resultHost={ctx.resultHost ?? null}
      />
    ),
  };
}
