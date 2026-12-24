import { Suspense, type ReactNode } from "react";
import type { Species } from "@pflanzendex/core";
import { SpeciesPicture, SpeciesPictureSkeleton } from "@/pokedex";
import { ChunkErrorBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";

type Token = () => Promise<string | undefined>;

/** The catalog picture of a species at the top of its profile (US-POK-03); the app wires `pokedex` into `catalog`. */
export const catalogPicture = (api: string, token: Token) =>
  function CatalogPicture(species: Species, fallback: ReactNode) {
    return (
      <ChunkErrorBoundary resetKey={species.id}>
        <Suspense fallback={<SpeciesPictureSkeleton />}>
          <SpeciesPicture
            api={api}
            token={token}
            speciesId={species.id}
            species={species.latinName}
            family={species.familyLatin}
            fallback={fallback}
          />
        </Suspense>
      </ChunkErrorBoundary>
    );
  };
