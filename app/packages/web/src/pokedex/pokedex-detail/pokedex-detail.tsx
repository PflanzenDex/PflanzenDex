import type { CaughtCultivar, CaughtSpecies, Ownership } from "@pflanzendex/core";
import { useCallback } from "react";
import { loadCardPage } from "@/collection";
import { SCREEN_STALE_TIME, useRequest } from "@/shared/data";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  PLANTS_MODE_ADDRESS,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedPageLink } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { OutsideLinkText } from "@/shared/patterns/elements/outside-link-text/outside-link-text";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Chips, catchDateText } from "../pokedex-cards/pokedex-cards";
import { WikipediaSource } from "../pokedex-cards/collector-card/wikipedia-source/wikipedia-source";
import { OWNERSHIP_KEY, loadOwnership } from "../caught/ownership-api";
import table from "../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/** Where the account's data is read from. */
export type PlantsSource = { api: string; token: () => Promise<string | undefined> };

/** What the keeper has of one species, or of one cultivar entry (which carries no chips and no cultivars of its own). */
type Catch = Pick<CaughtSpecies, "speciesId" | "specimenCount" | "caughtDate"> &
  Partial<Pick<CaughtSpecies, "chips" | "cultivars">>;

/** The entry whose plants these are: a species whose plants are all of one cultivar entry has them under that entry. */
const plantsOf = (c: Catch): string =>
  c.cultivars?.find((v) => v.specimenCount === c.specimenCount)?.speciesId ?? c.speciesId;

/**
 * The address "Deine Pflanzen" opens: the plant itself when the species has exactly one, else the list of the plants. The
 * plants list has no filter by species yet, so a species with several plants opens the whole list (US-QS-32, F-0218). The one
 * plant is read only then, and a failed or pending read leaves the list as the target: the row is never dead (P-10).
 */
function usePlantsAddress(c: Catch, { api, token }: PlantsSource): string {
  const species = plantsOf(c);
  const plant = useRequest({
    queryKey: ["collection", "species-plant", species],
    token,
    load: (t) => loadCardPage(api, t, { species, limit: 2 }),
    enabled: c.specimenCount === 1,
    fresh: true,
  });
  const cards = plant.status === "ready" ? plant.value?.cards : undefined;
  const only = cards?.length === 1 ? cards[0] : undefined;
  return only ? plantAddress(only.id) : PLANTS_MODE_ADDRESS;
}

/** The caught cultivar entries of a species, each a row to its own page (US-VAR-02). */
function Cultivars({ cultivars }: { cultivars: readonly CaughtCultivar[] }) {
  return (
    <GroupedList label={ui("detail.cultivars")}>
      {cultivars.map((v) => {
        const link = pushedPageLink("collection", "species", v.speciesId);
        const name = speciesLines(v.latinName, v.germanName);
        return (
          <GroupedRow
            key={v.speciesId}
            to={link.to}
            linkState={link.state}
            title={name.title}
            meta={name.meta}
          />
        );
      })}
    </GroupedList>
  );
}

/** A chip that names a cultivar with a row of its own is not said a second time. */
const otherChips = (c: Catch): readonly string[] =>
  (c.chips ?? []).filter((chip) => !c.cultivars?.some((v) => v.latinName.endsWith(` ${chip}`)));

/** The catch date once and "Deine Pflanzen" with the count, which opens the plant or the list (US-QS-32, F-0218). */
function Caught({ species: c, source }: { species: Catch; source: PlantsSource }) {
  const plantsAddress = usePlantsAddress(c, source);
  return (
    <Stack dense>
      <GroupedList>
        <GroupedRow
          title={ui("detail.caughtOn")}
          trailing={catchDateText(c.caughtDate) ?? ui("detail.unknown")}
        />
        <GroupedRow title={ui("detail.plants")} trailing={c.specimenCount} to={plantsAddress} />
      </GroupedList>
      {c.cultivars && <Cultivars cultivars={c.cultivars} />}
      <Chips chips={otherChips(c)} />
    </Stack>
  );
}

/** The catch behind the page of a species or of a cultivar entry; `undefined` where nothing is caught. */
const catchOf = (caught: readonly CaughtSpecies[], speciesId: string): Catch | undefined =>
  caught.find((c) => c.speciesId === speciesId) ??
  caught.flatMap((c) => c.cultivars ?? []).find((v) => v.speciesId === speciesId);

/**
 * What the keeper has of one species, on top of its species page (US-POK-09): nothing for a species that is not caught.
 * The catch is derived from the specimens and read from the same copy as the species list, never stored (P-01).
 */
export function SpeciesKeeper(props: PlantsSource & { speciesId: string }) {
  const { api, token, speciesId } = props;
  const load = useCallback((t: string) => loadOwnership(api, t), [api]);
  return (
    <LoadFrame
      queryKey={OWNERSHIP_KEY}
      token={token}
      load={load}
      loadingText={ui("keeper.loading")}
      loadingStatus={<></>}
      staleTime={SCREEN_STALE_TIME}
      retryOnMount={false}
    >
      {(ownership: Ownership) => {
        const species = catchOf(ownership.caught, speciesId);
        return species ? <Caught species={species} source={{ api, token }} /> : null;
      }}
    </LoadFrame>
  );
}

/** The credit of a Wikipedia story on the species page: the line of the collector card, with source and license (FR-POK-07). */
export function SpeciesStoryCredit({ href, label }: { href: string | null; label: string }) {
  return (
    <WikipediaSource
      label={label}
      sourceUrl={href}
      shown
      className="inline-flex min-h-11 items-center text-muted-foreground"
    />
  );
}

/** The link of a source line of a species to its outside site, with the outside-link mark (US-POK-09, SG-PHOTO-04). */
export function SpeciesSourceLink({ href, text }: { href: string; text: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-[44px] items-center text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <OutsideLinkText text={text} />
    </a>
  );
}
