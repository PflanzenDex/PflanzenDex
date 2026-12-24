// Public interface of the module `pokedex` (ADR 0003): page with the caught species (US-POK-06), and the parts of the
// collector cards that other modules show (the Wikipedia source of a suggestion card, US-ENT-01).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const PokedexPage = lazyPage(() =>
  import("./pokedex-page/pokedex-page").then((m) => ({ default: m.PokedexPage })),
);
// The page of the milestones, `/collection/milestones` (US-POK-11): lazy, the app's route renders it.
export const MilestonesPage = lazyPage(() =>
  import("./milestones/milestones-page/milestones-page").then((m) => ({
    default: m.MilestonesPage,
  })),
);
// The page of the details of one collector card, `/collection/card/<species>` (US-QS-32): lazy, the app's route renders it.
export const CollectorCardPage = lazyPage(() =>
  import("./pokedex-cards/collector-card-page/collector-card-page").then((m) => ({
    default: m.CollectorCardPage,
  })),
);
export { WikipediaSource } from "./pokedex-cards/collector-card/wikipedia-source/wikipedia-source";
// The credit of a card picture: author, license and Commons file page of a stored picture, else the article link (US-POK-03).
export { PictureSource } from "./pokedex-cards/collector-card/picture-source/picture-source";
// The catalog picture of one species with its credit, for the species profile of the catalog (US-POK-03, issue 2979).
export const SpeciesPicture = lazyPage(() =>
  import("./pokedex-detail/species-picture/species-picture").then((m) => ({
    default: m.SpeciesPicture,
  })),
);
export { SpeciesPictureSkeleton } from "./pokedex-detail/species-picture/species-picture.skeleton";
// The skeleton of the species mode, the mode's skeleton on "Sammlung" (US-QS-14, issue 1727).
export { PokedexPageSkeleton } from "./pokedex-page/pokedex-page.skeleton";
// The ids of the caught species for the catalog's quick filter on "Entdecken" (US-QS-15, US-QS-21, issue 2587): the hook and the
// ownership call only, so the page itself stays out of the chunk of "Entdecken".
