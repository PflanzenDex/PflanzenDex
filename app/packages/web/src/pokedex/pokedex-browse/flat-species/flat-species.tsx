import { DIFFICULTY_SORT, type CaughtSpecies, type PokedexSort } from "@pflanzendex/core";
import { IndexedList } from "@/shared/lists/indexed-list/indexed-list";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { germanNameOf } from "@/shared/species-name/species-name";
import { SpeciesList } from "../../pokedex-cards/pokedex-cards";
import { ByDifficulty } from "../by-difficulty/by-difficulty";
import table from "../../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/** The name a species is sorted and filed by: the one its row shows, the German name where there is one (P-08). */
const shownName = (c: CaughtSpecies): string => germanNameOf(c.species, c.germanName) ?? c.species;

/**
 * The species of a sort without family groups (US-QS-32): the heading of the list counts them, "Alle · n Arten", and "n von
 * m Arten" while a search or filter hides some. Over 100 species sorted by name have the letter strip at the trailing edge
 * (SG-LIST-11, issue 2419). By difficulty (US-BES-05) the species without one stand last, under a heading of their own.
 */
export function FlatSpecies(props: {
  species: readonly CaughtSpecies[];
  total: number;
  sort: PokedexSort;
  resetKey: string;
  level: 2 | 3;
}) {
  const { species } = props;
  // The number never breaks from its word in the heading (SG-TYPE-07).
  const total = plurals(table).counted("species", props.total);
  const heading =
    species.length === props.total
      ? ui("browse.all", { total })
      : ui("browse.shown", { shown: species.length, total });
  return (
    <GroupedList free sticky="page" level={props.level} label={heading}>
      {props.sort === DIFFICULTY_SORT ? (
        <ByDifficulty
          species={species}
          resetKey={props.resetKey}
          level={props.level === 2 ? 3 : 4}
        />
      ) : (
        <IndexedList
          items={species}
          nameOf={shownName}
          byName={props.sort === "alphabetical"}
          label={ui("letterIndex")}
        >
          <SpeciesList label={ui("browse.label")} species={species} resetKey={props.resetKey} />
        </IndexedList>
      )}
    </GroupedList>
  );
}
