import { Suspense } from "react";
import type { SpeciesParts } from "@/catalog";
import { SpeciesKeeper, SpeciesSourceLink } from "@/pokedex";
import { ChunkErrorBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";

type Token = () => Promise<string | undefined>;

/**
 * What other modules show on the species page: the account's catch on top and the link of the source lines (US-POK-09,
 * issue 1984). The catalog imports neither `pokedex` nor `collection`; the app wires them in (ADR 0003).
 */
export const speciesParts = (api: string, token: Token): SpeciesParts => ({
  keeper: (species) => (
    <ChunkErrorBoundary resetKey={species.id}>
      <Suspense fallback={null}>
        <SpeciesKeeper api={api} token={token} speciesId={species.id} />
      </Suspense>
    </ChunkErrorBoundary>
  ),
  sourceLink: (href, text) => (
    <Suspense fallback={text}>
      <SpeciesSourceLink href={href} text={text} />
    </Suspense>
  ),
});
