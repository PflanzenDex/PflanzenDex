import type { CaughtSpecies } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SpeciesList } from "../../pokedex-cards/pokedex-cards";
import table from "../../pokedex-page/pokedex-page.de.json";

const ui = texts(table);

/**
 * The species from easy to hard (US-BES-05): the same rows as in every order, each with its difficulty on the meta line. The
 * species without a known difficulty stand last, under a heading that says so and counts them (SG-LIST-06, P-08).
 */
export function ByDifficulty(props: {
  species: readonly CaughtSpecies[];
  resetKey: string;
  /** The heading level of the unknown ones: one below the heading of the whole list. */
  level: 3 | 4;
}) {
  const known = props.species.filter((c) => (c.difficulty ?? null) !== null);
  const unknown = props.species.filter((c) => (c.difficulty ?? null) === null);
  const count = unknown.length;
  // One walk over both lists, in the order they are shown (US-QS-34).
  const order = [...known, ...unknown].map((c) => c.speciesId);
  return (
    <Stack>
      {known.length > 0 && (
        <SpeciesList
          label={ui("browse.label")}
          species={known}
          order={order}
          resetKey={props.resetKey}
          showDifficulty
          {...(count > 0 ? { end: false } : {})}
        />
      )}
      {count > 0 && (
        <GroupedList
          free
          level={props.level}
          label={ui(count === 1 ? "difficultyUnknown.one" : "difficultyUnknown.other", { count })}
        >
          <SpeciesList
            label={ui("browse.label")}
            species={unknown}
            order={order}
            resetKey={props.resetKey}
            end={props.species.length}
          />
        </GroupedList>
      )}
    </Stack>
  );
}
