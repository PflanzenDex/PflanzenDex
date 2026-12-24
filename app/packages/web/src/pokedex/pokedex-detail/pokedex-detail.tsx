import type { CaughtSpecies } from "@pflanzendex/core";
import { loadCardPage } from "@/collection";
import { useRequest } from "@/shared/data";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  PLANTS_MODE_ADDRESS,
  plantAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";
import { germanNameOf } from "@/shared/species-name/species-name";
import { Chips, catchDateText } from "../pokedex-cards/pokedex-cards";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../pokedex-page/pokedex-page.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SpeciesPicture } from "./species-picture/species-picture";

const ui = texts(table);

/**
 * A source is a link only if it is a plain http(s) address; anything else is shown as text, never as a link. User name
 * and password in the address are dropped, so they never reach the page (P-05).
 */
function webAddress(source: string): URL | null {
  try {
    const url = new URL(source);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.username = "";
    url.password = "";
    return url;
  } catch {
    return null;
  }
}

function Source(props: { source: string | null }) {
  if (props.source === null) return <p>{ui("detail.source.unknown")}</p>;
  const url = webAddress(props.source);
  if (url === null) return <p>{ui("detail.source.text", { source: props.source })}</p>;
  return (
    <p>
      <a
        href={url.href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[44px] items-center text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {ui("detail.source.open", { host: url.hostname })}
      </a>
    </p>
  );
}

const family = (c: CaughtSpecies) =>
  c.familyLatin === null
    ? ui("detail.unknown")
    : c.familyGerman === null
      ? c.familyLatin
      : `${c.familyGerman} (${c.familyLatin})`;

/** Where the plants of the account are read from; without it "Deine Pflanzen" opens the list of all plants (US-QS-32). */
export type PlantsSource = { api: string; token: () => Promise<string | undefined> };

/**
 * The address "Deine Pflanzen" opens: the plant itself when the species has exactly one, else the list of the plants. The
 * plants list has no filter by species yet, so a species with several plants opens the whole list (US-QS-32, F-0218). The one
 * plant is read only then, and a failed or pending read leaves the list as the target: the row is never dead (P-10).
 */
function usePlantsAddress(c: CaughtSpecies, source: PlantsSource | undefined): string {
  const single = source !== undefined && c.specimenCount === 1;
  const { api, token } = source ?? { api: "", token: async () => undefined };
  const plant = useRequest({
    queryKey: ["collection", "species-plant", c.speciesId],
    token,
    load: (t) => loadCardPage(api, t, { species: c.speciesId, limit: 2 }),
    enabled: single,
    fresh: true,
  });
  const cards = plant.status === "ready" ? plant.value?.cards : undefined;
  const only = cards?.length === 1 ? cards[0] : undefined;
  return only ? plantAddress(only.id) : PLANTS_MODE_ADDRESS;
}

/**
 * The catalog picture of the species with its source and license (US-POK-03, issue 2979); without one the missing image is
 * said and nothing is invented (P-08).
 */
function Picture({
  species: c,
  source,
}: {
  species: CaughtSpecies;
  source: PlantsSource | undefined;
}) {
  const missing = (
    <div className="grid min-h-24 place-items-center rounded-xl border border-dashed border-border bg-card text-muted-foreground">
      {ui("detail.noImage")}
    </div>
  );
  if (source === undefined) return missing;
  return (
    <SpeciesPicture
      api={source.api}
      token={source.token}
      speciesId={c.speciesId}
      species={c.species}
      family={c.familyLatin}
      fallback={missing}
    />
  );
}

/**
 * The details of one caught species (US-POK-09), the content of its layer (US-QS-22): "Schließen" and Escape belong to
 * the layer. The facts are the rows of one flat group (SG-SHAPE-03, SG-LIST-04): genus, family, the catch date once, and
 * "Deine Pflanzen" with the count, which opens the plant (US-QS-32, F-0218).
 */
export function SpeciesDetail(props: { species: CaughtSpecies; plants?: PlantsSource }) {
  const { species: c } = props;
  const plantsAddress = usePlantsAddress(c, props.plants);
  return (
    <section
      className="min-w-0 break-words [&_p]:m-0"
      aria-label={ui("detail.label", { species: c.species })}
    >
      <Stack>
        <Picture species={c} source={props.plants} />
        {/* The sheet title is the German name, or the scientific name when there is none: the body names the species only once more, in italics (US-QS-32). */}
        {germanNameOf(c.species, c.germanName) !== null && (
          <p className="text-sm text-muted-foreground">
            <i>{c.species}</i>
          </p>
        )}
        <GroupedList>
          <GroupedRow title={ui("detail.genus")} trailing={c.genus} />
          <GroupedRow title={ui("detail.family")} trailing={family(c)} />
          <GroupedRow
            title={ui("detail.caughtOn")}
            trailing={catchDateText(c.caughtDate) ?? ui("detail.unknown")}
          />
          <GroupedRow title={ui("detail.plants")} trailing={c.specimenCount} to={plantsAddress} />
        </GroupedList>
        <Chips chips={c.chips} />
        <Source source={c.source} />
      </Stack>
    </section>
  );
}

/** The one filled action of the species layer: it stays in place under the scrolling details (US-QS-15, `primaryAction`). */
export function SpeciesProfileAction(props: { speciesId: string; onOpen: (id: string) => void }) {
  return (
    <Button type="button" onClick={() => props.onOpen(props.speciesId)}>
      {ui("detail.profile")}
    </Button>
  );
}
