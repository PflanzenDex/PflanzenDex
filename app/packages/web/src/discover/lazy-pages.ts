// The lazy pages of `discover` (DS-08), re-exported by `index.ts`. They stay out of the start chunk: only the skeleton
// of the module is needed at start, and a module that is in the start chunk keeps all its exports (DS-08, QG-U6).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const DiscoverPage = lazyPage(() =>
  import("./discover-page/discover-page").then((m) => ({ default: m.DiscoverPage })),
);
// The page of the details of one suggestion card, `/discover/card/<species>` (US-QS-32): lazy, the app's route renders it.
export const SuggestionCardPage = lazyPage(() =>
  import("./suggestion-card/suggestion-card-page/suggestion-card-page").then((m) => ({
    default: m.SuggestionCardPage,
  })),
);
