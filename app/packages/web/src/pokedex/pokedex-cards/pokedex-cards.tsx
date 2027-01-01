import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { familyOf, speciesLines } from "@/shared/species-name/species-name.lines";
import { useOpenPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { walkRowId, walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import type { CaughtSpecies } from "@pflanzendex/core";
import { DIFFICULTY } from "@/catalog";
import { catchDateText } from "./collector-card/catch-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./collector-card/collector-card.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";

const ui = texts(table);

/** Small pills for the additions of a species (chips). */
export function Chips(props: { chips: readonly string[] }) {
  if (props.chips.length === 0) return null;
  return (
    <ControlRow as="ul" label={ui("chips.label")}>
      {props.chips.map((chip) => (
        <li
          key={chip}
          className="rounded-full border border-border px-2.5 py-0.5 text-sm text-muted-foreground"
        >
          {chip}
        </li>
      ))}
    </ControlRow>
  );
}

export { catchDateText };

/**
 * One caught species as an object row (US-QS-22, US-QS-32, SG-LIST-03, FX-35 step 5): the drawn placeholder (CaughtSpecies
 * has no photo, P-08), the name and one meta line. The meta line is the scientific name, then the family (`speciesLines`,
 * SG-TYPE-08); the catch date is on the species page, not on the row (owner decision 2026-12-15, issue 1912). Under the
 * heading of a family (`showFamily` false) the family is not repeated. In the order "Schwierigkeit" (`showDifficulty`) the
 * meta line ends with the difficulty (US-BES-05); an unknown one is not named on the row, its section says it (P-08).
 * Choosing the row opens the page of the species in the stack of the Sammlung (US-POK-09). It passes `order`, the species
 * ids of the list as it shows them, so the page can step to the neighbours (US-QS-34). The wrapper keeps the `data-species`
 * hook of the lists and their tests.
 */
export function SpeciesRow(props: {
  c: CaughtSpecies;
  showFamily?: boolean;
  showDifficulty?: boolean;
  order?: readonly string[] | undefined;
}) {
  const { c, showFamily = true } = props;
  const openPage = useOpenPage();
  const level = props.showDifficulty ? DIFFICULTY[c.difficulty ?? 0] : undefined;
  const { title, meta } = speciesLines(
    c.species,
    c.germanName,
    showFamily ? familyOf(c.familyGerman, c.familyLatin) : null,
    level ? ui("row.difficulty", { level: level.toLocaleLowerCase("de") }) : null,
  );
  return (
    <div data-species={c.species}>
      <ObjectRow
        id={walkRowId(c.speciesId)}
        title={title}
        meta={meta}
        onClick={() =>
          openPage("collection", "species", c.speciesId, { state: walkState(props.order ?? []) })
        }
      />
    </div>
  );
}

/**
 * The caught species as one scrolling list of object rows in one group (US-POK-06, US-QS-22, US-QS-32); a tap opens the page of the
 * species (US-POK-09); the German name is shown where it is known, never invented (P-08).
 */
export function SpeciesList(props: {
  label: string;
  species: readonly CaughtSpecies[];
  resetKey: string;
  showDifficulty?: boolean;
  /** The count of the end marker of a list that has a second part; `false` shows none (SG-LIST-01). */
  end?: number | false;
  /** The order of all species of the view, where this list is a part of it; else the order of this list (US-QS-34). */
  order?: readonly string[] | undefined;
}) {
  const size = useRowPageSize();
  const order = props.order ?? props.species.map((c) => c.speciesId);
  return (
    <ScrollEntries
      items={props.species}
      pageSize={size}
      label={props.label}
      resetKey={props.resetKey}
      getKey={(c) => c.species}
      listClassName={OBJECT_GROUP}
      {...(props.end === undefined ? {} : { end: props.end })}
      renderItem={(c) => (
        <SpeciesRow c={c} order={order} showDifficulty={props.showDifficulty ?? false} />
      )}
    />
  );
}
