import { Suspense, useCallback, useEffect, useState } from "react";
import type { SpeciesParts } from "@/catalog";
import { SpeciesCare } from "@/collection";
import {
  loadOwnership,
  OWNERSHIP_KEY,
  SpeciesKeeper,
  SpeciesSourceLink,
  SpeciesStoryCredit,
} from "@/pokedex";
import { SCREEN_STALE_TIME, useRequest } from "@/shared/data";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { ChunkErrorBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";
import { Skeleton } from "@/shared/ui/skeleton";

type Token = () => Promise<string | undefined>;

const SpeciesActions = lazyPage(() =>
  import("../species-actions/species-actions").then((m) => ({ default: m.SpeciesActions })),
);

const PLACEHOLDER = <Skeleton className="min-h-[44px] w-full" />;

/**
 * Whether the keeper block can take its place: its code and the shared ownership read are both there (US-QS-14, DS-54).
 * Both start with the species read. A failed read settles too, and the block says so itself (P-10).
 */
function useKeeperSettled(api: string, token: Token): boolean {
  const load = useCallback((t: string) => loadOwnership(api, t), [api]);
  const read = useRequest({
    queryKey: OWNERSHIP_KEY,
    token,
    load,
    staleTime: SCREEN_STALE_TIME,
  });
  const [code, setCode] = useState(() => SpeciesKeeper.loaded() !== null);
  useEffect(() => {
    if (code) return;
    const arrived = () => setCode(true);
    // A chunk that failed settles too: the block's boundary shows it.
    void SpeciesKeeper.load().then(arrived, arrived);
  }, [code]);
  const settled = code && read.status !== "pending";
  // A page that has shown stays: "Erneut versuchen" in the block reads again and must not bring the page skeleton back.
  const [shown, setShown] = useState(settled);
  if (settled && !shown) setShown(true);
  return shown || settled;
}

/**
 * What other modules show on the species page: the account's catch on top, its care values, the actions that depend on the
 * catch and on the wishlist, the link of the source lines and the credit of a Wikipedia story (US-POK-09, US-BES-09,
 * FR-POK-07, issue 1984, issue 1873). The catalog imports no `pokedex`, `collection` or `wishlist`; the app wires them in
 * (ADR 0003).
 */
export const speciesParts = (api: string, token: Token): SpeciesParts => ({
  useKeeperSettled: () => useKeeperSettled(api, token),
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
  wikipediaCredit: (href, label) => (
    <Suspense fallback={PLACEHOLDER}>
      <SpeciesStoryCredit href={href} label={label} />
    </Suspense>
  ),
});
