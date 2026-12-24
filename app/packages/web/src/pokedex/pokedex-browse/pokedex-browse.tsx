import {
  browsePokedex,
  DIFFICULTY_SORT,
  type CaughtSpecies,
  type PokedexSort,
} from "@pflanzendex/core";
import { useRef } from "react";
import { useSearchParams } from "react-router";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { useExitValue } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { IndexedList } from "@/shared/lists/indexed-list/indexed-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupSections } from "@/shared/lists/grouped-list/grouped-sections/grouped-sections";
import { ByDifficulty } from "./by-difficulty/by-difficulty";
import type { SectionGroup } from "@/shared/lists/grouped-list/grouped-sections/group-section/group-section";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { SpeciesList, SpeciesRow, speciesLayerId } from "../pokedex-cards/pokedex-cards";
import { germanNameOf } from "@/shared/species-name/species-name";
import { Controls } from "../pokedex-controls/pokedex-controls";
import { familyCaption } from "./family-caption";
import { BrowseLayers } from "./browse-layers/browse-layers";
import type { PlantsSource } from "../pokedex-detail/pokedex-detail";
import { useBrowseAddress } from "./use-browse-address";
import table from "../pokedex-page/pokedex-page.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

/** The name a species is sorted and filed by: the one its row shows, the German name where there is one (P-08). */
const shownName = (c: CaughtSpecies): string => germanNameOf(c.species, c.germanName) ?? c.species;

const plural = (n: number) => ui(n === 1 ? "species.one" : "species.other", { count: n });

/**
 * Search, filter and sort of the caught species (US-POK-08) on one screen (US-QS-22): the row of search and "Filter",
 * and the species as pages of compact entries. The three choices live in the address (`q`, `filter`, `sort`; US-QS-32,
 * F-0143), so a reload or a link shows the same list. "Fehlend" needs the catalog tree and "Artenarm" the species count of
 * the genus (both US-POK-03): while they do not exist the layer "Filter" does not offer them (P-08). A species opens its
 * details in a layer.
 */
export function Browse(props: {
  caught: readonly CaughtSpecies[];
  onOpenSpecies?: (id: string) => void;
  /** Where the species layer reads the plant of "Deine Pflanzen" from (US-QS-32, F-0218). */
  plants?: PlantsSource;
  /** The heading level of the families: one below the heading of the page or its section (SG-HEAD-03). */
  level?: 2 | 3;
}) {
  const { caught, onOpenSpecies, plants } = props;
  const address = useBrowseAddress();
  const { query, sort } = address;
  const poorKnown = caught.some((c) => c.genusSpeciesCount !== null);
  // A link to "Artenarm" shows all while no species count is known: the filter is not offered then (P-08).
  const filter = address.filter === "species_poor" && !poorKnown ? "all" : address.filter;
  const search = useRef<HTMLInputElement>(null);
  const [params] = useSearchParams();
  const chosen = caught.find((c) => speciesLayerId(c.species) === params.get("sheet"));
  // The species layer keeps its species while it slides out: the address has lost it at once (US-QS-15, F12).
  const shownChosen = useExitValue(chosen);
  if (caught.length === 0) return <NothingCaught />;
  const result = browsePokedex(caught, { query, filter, sort });
  const shown =
    sort === "family" ? result.groups.reduce((n, g) => n + g.caught, 0) : result.flat.length;
  const reset = () => {
    address.reset();
    search.current?.focus();
  };
  return (
    <Stack dense fill>
      <Controls query={query} searchRef={search} onQuery={address.onQuery} />
      {shown !== caught.length && <ShownCount shown={shown} total={caught.length} />}
      {shown === 0 ? (
        <NoHit onReset={reset} />
      ) : (
        <Ordered
          result={result}
          sort={sort}
          resetKey={`${query}|${filter}|${sort}`}
          level={props.level ?? 2}
        />
      )}
      <BrowseLayers
        filter={filter}
        sort={sort}
        poorKnown={poorKnown}
        onFilter={address.onFilter}
        onSort={address.onSort}
        chosen={shownChosen}
        onOpenSpecies={onOpenSpecies}
        plants={plants}
      />
    </Stack>
  );
}

/** The hits in the chosen order: by family in sections, by difficulty with the unknown ones last, else one list. */
function Ordered(props: {
  result: ReturnType<typeof browsePokedex>;
  sort: PokedexSort;
  resetKey: string;
  level: 2 | 3;
}) {
  const { result, sort, resetKey, level } = props;
  if (sort === "family") return <Families result={result} level={level} />;
  if (sort === DIFFICULTY_SORT)
    return <ByDifficulty species={result.flat} resetKey={resetKey} level={level} />;
  return (
    // Over 100 species sorted by name: the letter strip at the trailing edge (SG-LIST-11, issue 2419).
    <IndexedList
      items={result.flat}
      nameOf={shownName}
      byName={sort === "alphabetical"}
      label={ui("letterIndex")}
    >
      <SpeciesList label={ui("browse.label")} species={result.flat} resetKey={resetKey} />
    </IndexedList>
  );
}

/** "n von m Arten" while a search or filter hides some of the caught species. */
function ShownCount(props: { shown: number; total: number }) {
  return (
    <p className="m-0 text-sm text-muted-foreground">
      {ui("browse.shown", { shown: props.shown, total: plural(props.total) })}
    </p>
  );
}

function NothingCaught() {
  return (
    <EmptyState
      title={ui("browse.empty.title")}
      description={ui("browse.empty.description")}
      action={{ label: ui("browse.empty.action"), href: "/collection" }}
    />
  );
}

function NoHit(props: { onReset: () => void }) {
  return (
    <EmptyState
      title={ui("browse.noHit.title")}
      description={ui("browse.noHit.description")}
      action={{ label: ui("browse.noHit.action"), onClick: props.onReset }}
    />
  );
}

/**
 * The species by family (SG-LIST-06): every family is a section of one scrolling list, in the order of the sort, the species
 * without a known family last ("Familie unbekannt"). The heading names the family and the species caught of it, "Moraceae · 2
 * Arten"; it compares with the species count of the family only where the catalog tree knows it (US-POK-03, P-08, F-0142).
 */
function Families(props: { result: ReturnType<typeof browsePokedex>; level: 2 | 3 }) {
  const groups: SectionGroup<CaughtSpecies>[] = props.result.groups.map((g) => {
    const name = g.family === null ? ui("browse.noFamily") : g.family;
    const german = g.familyGerman === null ? "" : ` (${g.familyGerman})`;
    // Without a family there is no family total to compare with: "1 Art" (P-08). The heading names the count with its noun (F-0142).
    const caption = g.family === null ? plural(g.caught) : familyCaption(g.caught, g.total);
    return {
      key: g.family ?? "none",
      label: name,
      count: g.caught,
      countText: plural(g.caught),
      heading: `${name}${german} · ${caption}`,
      items: g.species,
    };
  });
  return (
    <GroupSections
      label={ui("browse.label")}
      level={props.level}
      groups={groups}
      list={{
        listLabel: ui("browse.label"),
        pageSize: 20,
        getKey: (c) => c.species,
        listClassName: OBJECT_GROUP,
        renderItem: (c) => <SpeciesRow c={c} showFamily={false} />,
      }}
    />
  );
}
