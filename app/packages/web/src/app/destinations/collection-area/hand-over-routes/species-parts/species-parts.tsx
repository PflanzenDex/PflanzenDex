import { Suspense } from "react";
import type { SpeciesParts } from "@/catalog";
import { SpeciesCare } from "@/collection";
import { SpeciesKeeper, SpeciesSourceLink } from "@/pokedex";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { ChunkErrorBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";
import { Skeleton } from "@/shared/ui/skeleton";

type Token = () => Promise<string | undefined>;

const SpeciesActions = lazyPage(() =>
  import("../species-actions/species-actions").then((m) => ({ default: m.SpeciesActions })),
);

const PLACEHOLDER = <Skeleton className="min-h-[48px] w-full" />;

/**
 * What other modules show on the species page: the account's catch on top, its care values, the actions that depend on the
 * catch and on the wishlist, and the link of the source lines (US-POK-09, US-BES-09, issue 1984, issue 1873). The catalog
 * imports no `pokedex`, `collection` or `wishlist`; the app wires them in (ADR 0003).
 */
export const speciesParts = (api: string, token: Token): SpeciesParts => ({
  keeper: (species) => (
    <ChunkErrorBoundary resetKey={species.id}>
      <Suspense fallback={null}>
        <SpeciesKeeper api={api} token={token} speciesId={species.id} />
      </Suspense>
    </ChunkErrorBoundary>
  ),
  add: (species, onAdd) => (
    <ChunkErrorBoundary resetKey={species.id}>
      <Suspense fallback={PLACEHOLDER}>
        <SpeciesActions api={api} token={token} species={species} onAdd={onAdd} />
      </Suspense>
    </ChunkErrorBoundary>
  ),
  care: (species, slot) => (
    <ChunkErrorBoundary resetKey={species.id}>
      <Suspense
        fallback={
          <Stack>
            {PLACEHOLDER}
            {slot.edit}
          </Stack>
        }
      >
        <SpeciesCare api={api} token={token} species={species} slot={slot} />
      </Suspense>
    </ChunkErrorBoundary>
  ),
  sourceLink: (href, text) => (
    <Suspense fallback={text}>
      <SpeciesSourceLink href={href} text={text} />
    </Suspense>
  ),
});
