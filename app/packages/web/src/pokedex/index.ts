// Public interface of the module `pokedex` (ADR 0003): page with the caught species (US-POK-06), and the parts of the
// collector cards that other modules show (the Wikipedia source of a suggestion card, US-ENT-01).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const PokedexPage = lazyPage(() =>
  import("./pokedex-page/pokedex-page").then((m) => ({ default: m.PokedexPage })),
);
// The page "Fortschritt", `/collection/progress` (US-QS-32, US-POK-10): lazy, the app's route renders it.
export const ProgressPage = lazyPage(() =>
  import("./collector-rank/progress-page/progress-page").then((m) => ({
    default: m.ProgressPage,
  })),
);
// The page of the milestones, `/collection/milestones` (US-POK-11): lazy, the app's route renders it.
export const MilestonesPage = lazyPage(() =>
  import("./milestones/milestones-page/milestones-page").then((m) => ({
    default: m.MilestonesPage,
  })),
);
// The grid of the collector cards, `/collection/cards` (US-POK-01, issue 1855): lazy, the app's route renders it.
export const CollectorCardsPage = lazyPage(() =>
  import("./pokedex-cards/collector-cards/collector-cards").then((m) => ({
    default: m.CollectorCards,
  })),
);
// The grid, "Fortschritt" and "Meilensteine" until their code is there: the route's fallback (US-QS-14, issue 1697).
export { CollectorCardsWaiting } from "./pokedex-cards/collector-cards/collector-cards.waiting";
export { ProgressWaiting } from "./collector-rank/progress-page/progress-page.waiting";
export { MilestonesWaiting } from "./milestones/milestones-page/milestones-page.waiting";
// The page of the details of one collector card, `/collection/card/<species>` (US-QS-32): lazy, the app's route renders it.
export const CollectorCardPage = lazyPage(() =>
  import("./pokedex-cards/collector-card-page/collector-card-page").then((m) => ({
    default: m.CollectorCardPage,
  })),
);
export { WikipediaSource } from "./pokedex-cards/collector-card/wikipedia-source/wikipedia-source";
// The credit of a card picture: author, license and Commons file page of a stored picture, else the article link (US-POK-03).
export { PictureSource } from "./pokedex-cards/collector-card/picture-source/picture-source";
// The link of a source to its outside site, which the app hands to the source lines of other modules (US-VAR-08, F-0045).
export { SourceLink } from "./pokedex-cards/collector-card/sources-row/sources-row";
// The catalog picture of one species with its credit, for the species profile of the catalog (US-POK-03, issue 2979).
export const SpeciesPicture = lazyPage(() =>
  import("./pokedex-detail/species-picture/species-picture").then((m) => ({
    default: m.SpeciesPicture,
  })),
);
export { SpeciesPictureSkeleton } from "./pokedex-detail/species-picture/species-picture.skeleton";
// What the species page shows of the account's own catch, the link of its source lines and the credit of a Wikipedia story
// (US-POK-09, FR-POK-07): the catalog does not import the pokedex, the app hands them over (ADR 0003). Lazy, they belong to
// the species page.
export const SpeciesKeeper = lazyPage(() =>
  import("./pokedex-detail/pokedex-detail").then((m) => ({ default: m.SpeciesKeeper })),
);
export const SpeciesSourceLink = lazyPage(() =>
  import("./pokedex-detail/pokedex-detail").then((m) => ({ default: m.SpeciesSourceLink })),
);
export const SpeciesStoryCredit = lazyPage(() =>
  import("./pokedex-detail/pokedex-detail").then((m) => ({ default: m.SpeciesStoryCredit })),
);
// The former address of a species, `?sheet=species-<latin>`: it leads to the page of that species (US-POK-09).
export const OldSpeciesSheet = lazyPage(() =>
  import("./caught/old-species-sheet/old-species-sheet").then((m) => ({
    default: m.OldSpeciesSheet,
  })),
);
// Which species the account has caught: the actions of the species page depend on it (US-POK-06, issue 1873).
export { OWNERSHIP_KEY, loadOwnership } from "./caught/ownership-api";
