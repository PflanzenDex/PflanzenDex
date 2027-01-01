// Public interface of the flows (FR-QG-23 step 3, formerly the `shell` folder): the onboarding parts of "Heute" and the unlock page.
// The onboarding forms are their own chunks: they load only when they apply (#451, DS-08, QG-U6).
// The app root is not here: the entry imports it from its frame, so the start chunk does not carry these lazy parts (issue 2242).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";

export const TodayIntro = lazyPage(() =>
  import("./onboarding/today-intro/today-intro").then((m) => ({ default: m.TodayIntro })),
);
export const UnlockPage = lazyPage(() =>
  import("./unlock/unlock-page/unlock-page").then((m) => ({ default: m.UnlockPage })),
);
/** The lock view until its code is there: the route's fallback (US-QS-14, issue 1697). */
export { UnlockWaiting } from "./unlock/unlock-page/unlock-page.waiting";
/** The overview "Was die App kann" (US-ONB-06) is its own chunk: it loads when "Konto" shows it (DS-08). */
export const FunctionOverview = lazyPage(
  () => import("./onboarding/function-overview/function-overview"),
);
/**
 * The calm hint of the plant layer (US-ONB-07). Not lazy: it wraps the layer's content, which must not wait for a chunk;
 * its note is the lazy part (`HintNote`, DS-08), which loads with the question for a note (issue 3275).
 */
export {
  ContextHint,
  prefetchHints,
} from "./onboarding/today-intro/hint/context-hint/context-hint";
/** The occasion of the note "Erfolge" shows an account without a plant (US-ACH-02): "Konto" asks `ContextHint` for it. */
export { ACHIEVEMENTS_FIRST_PLANT } from "./onboarding/today-intro/hint/hint-api";
/**
 * The calm gesture note of a card deck (US-ENT-01, US-TAU-02): the host that `discover` and `swap` get as a slot, because the
 * modules do not know the onboarding flows. Not lazy, as `ContextHint`: its note is the lazy part.
 */
export { DeckNoteHost } from "./onboarding/today-intro/hint/deck-note-host/deck-note-host";
/** The quick flow for a further plant (US-ONB-01) is its own chunk: it loads at its address (DS-08). */
export const AddPlant = lazyPage(() =>
  import("./add-plant/add-plant").then((m) => ({ default: m.AddPlant })),
);
