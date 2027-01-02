import { useCallback, useEffect, useRef } from "react";
import { wishNameKey, zoneDerive, type Species } from "@pflanzendex/core";
import { loadZones } from "@/light";
import { OWNERSHIP_KEY, loadOwnership } from "@/pokedex";
import { createWish, loadCandidates, type WishInput } from "@/wishlist";
import {
  createKey,
  SCREEN_STALE_TIME,
  useFeature,
  useInvalidate,
  useWriteAction,
} from "@/shared/data";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  namedSpecies,
  nameInText,
  writtenName,
  type NamedSpecies,
} from "@/shared/species-name/species-name";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { useRequest } from "@/shared/request/use-request";
import { Button } from "@/shared/ui/button.with-write";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import table from "./species-actions.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** Everything the wishlist holds; a new wish refreshes it, the wishlist page included. */
const WISH_KEY = ["wishlist"] as const;
/** The open wishes as this page reads them: the wishlist page keeps its own copy under another key. */
const OPEN_WISHES_KEY = [...WISH_KEY, "open"] as const;

/** What a wish for this species says: the names and what the catalog and the keeper's zones let us derive (P-07, P-08). */
async function wishFor(api: string, token: string, species: Species): Promise<WishInput> {
  const zones = await loadZones(api, token);
  const target = zones.ok ? zoneDerive(species, zones.value) : undefined;
  return {
    name: species.latinName,
    ...(species.germanName ? { german: species.germanName } : {}),
    ...(species.difficulty ? { difficulty: species.difficulty } : {}),
    ...(target?.kind === "zone" ? { targetZoneId: target.zone.id } : {}),
  };
}

/** "Wunsch erfassen": one tap records the wish for this species (FR-WUN-01, US-QS-03). */
function useWish(api: string, token: Token, species: Species) {
  const write = useWriteAction(token, useInvalidate(WISH_KEY));
  const named = namedSpecies(species.latinName, species.germanName);
  const wish = () =>
    void write.run(
      async (t, options) => createWish(api, t, await wishFor(api, t, species), options),
      ui("wish.saved", { name: named ? writtenName(named) : species.latinName }),
      createKey("wish", "create"),
    );
  return { write, wish, named };
}

/**
 * Whether the account has a plant of this species, whether an open wish names it (by its Latin or its German name), and
 * whether the wishlist is on at all: the keeper's switch (US-ONB-09, P-12). Off, no wish is read.
 */
function useStanding(api: string, token: Token, species: Species) {
  const wishlist = useFeature("wishlist");
  // The page read it already (US-QS-14): a fresh copy and a failure are shown as they are, not read again.
  const owned = useRequest({
    queryKey: OWNERSHIP_KEY,
    token,
    load: useCallback((t: string) => loadOwnership(api, t), [api]),
    staleTime: SCREEN_STALE_TIME,
    retryOnMount: false,
  });
  const open = useRequest({
    queryKey: OPEN_WISHES_KEY,
    token,
    load: useCallback((t: string) => loadCandidates(api, t), [api]),
    enabled: wishlist,
  });
  const names = [species.latinName, species.germanName]
    .filter((name): name is string => Boolean(name))
    .map(wishNameKey);
  return {
    wishlist,
    pending: owned.status === "pending" || (wishlist && open.status === "pending"),
    caught: owned.value?.caught.some((c) => c.speciesId === species.id) ?? false,
    wished: open.value?.candidates.some((c) => names.includes(wishNameKey(c.name))) ?? false,
  };
}

/** The line that says what became of the wish: saved, or why not (P-10, SG-FEED-01). The species by both names. */
function WishOutcome({
  write,
  named,
}: {
  write: ReturnType<typeof useWriteAction>;
  named: NamedSpecies | undefined;
}) {
  return (
    <>
      {write.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {nameInText(write.message, named)}
        </p>
      )}
      {write.error && (
        <Banner variant="error" onDismiss={write.error.dismiss}>
          {errorText(write.error.code)}
        </Banner>
      )}
    </>
  );
}

/**
 * The actions of the species page (F-0043, Q-143, issue 1873): a species without a plant and without a wish offers
 * "Wunsch erfassen" with "Pflanze anlegen" beside it, a wished one "Pflanze anlegen", a caught one "Weitere Pflanze
 * anlegen". With the wishlist switched off no wish is offered. When the account cannot be read the page offers both ways,
 * the server refuses a doubled wish.
 */
export function SpeciesActions(props: {
  api: string;
  token: Token;
  species: Species;
  onAdd: () => void;
}) {
  const { api, token, species, onAdd } = props;
  const { wishlist, pending, caught, wished } = useStanding(api, token, species);
  const { write, wish, named } = useWish(api, token, species);
  const add = useRef<HTMLButtonElement>(null);
  const offer = wishlist && !caught && !wished;
  // The pressed "Wunsch erfassen" leaves once the wish stands: the focus goes on to the action that stays (NFR-13).
  useEffect(() => {
    if (write.message && !offer && document.activeElement === document.body) add.current?.focus();
  }, [write.message, offer]);
  if (pending)
    return (
      <SkeletonGroup label={ui("loading")}>
        <ControlRow>
          <Skeleton className="min-h-[44px] w-full" />
        </ControlRow>
      </SkeletonGroup>
    );
  return (
    <Stack dense>
      <ControlRow>
        {offer && (
          <Button
            type="button"
            variant="tinted"
            className="min-w-fit flex-1 px-4"
            writing={write.running}
            onClick={wish}
          >
            {ui("wish.add")}
          </Button>
        )}
        <Button
          ref={add}
          type="button"
          variant={offer ? "plain" : "tinted"}
          className="min-w-fit flex-1 px-4"
          onClick={onAdd}
        >
          {ui(caught ? "add.more" : "add.plant")}
        </Button>
      </ControlRow>
      <WishOutcome write={write} named={named} />
    </Stack>
  );
}
