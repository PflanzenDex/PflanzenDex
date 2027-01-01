import type { ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { pushedPageLink, type PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { FormerNames } from "@/shared/species-name/species-name.former";
import type { SpeciesView } from "../../species-api";
import { SourceRef } from "../origin-tab/origin-tab";
import { tradeNameGroups, type NameGroup } from "../origin-tab/sources";
import type { SpeciesParts } from "../species-parts";
import table from "../profile-view.de.json";

const t = texts(table);

/**
 * What the species page adds for trade-name proposals (US-VAR-01): the row that opens the form, which stands in the group
 * of the species link, and the list of the keeper's own proposals under it.
 */
export type TradeNameSlot = { action: ReactNode; list?: ReactNode };

/** The link to the species and the trade-name row in one group, with the keeper's proposals under it. */
function LinkedRows({
  parent,
  tab,
  tradeNames,
}: {
  parent: SpeciesView["parentSpecies"];
  tab: PageTab;
  tradeNames: TradeNameSlot | undefined;
}) {
  const link = parent ? pushedPageLink(tab, "species", parent.id) : null;
  return (
    <PageSections>
      <GroupedList>
        {parent && link && (
          <GroupedRow
            to={link.to}
            linkState={link.state}
            title={t("cultivar.species")}
            value={<i className={SCIENTIFIC}>{parent.latinName}</i>}
          />
        )}
        {tradeNames?.action}
      </GroupedList>
      {tradeNames?.list}
    </PageSections>
  );
}

/**
 * A name without a link takes the 44 px of a source link, so in every row the names stand the same distance above their
 * source.
 */
const unlinked = (name: string) => (
  <span className="inline-flex min-h-11 items-center">{name}</span>
);

/**
 * The names it is also sold as, once one of them has a source (US-VAR-01): one row per source, its names and under them its
 * "Quelle". The names without a stored source are the last row, with "unbekannt" (P-08).
 */
function SourcedNames(props: {
  groups: NameGroup[];
  link: SpeciesParts["sourceLink"];
  level: 2 | 3;
}) {
  const unknown = { name: t("source.unknown"), href: null };
  return (
    <GroupedList label={t("cultivar.soldAsLabel")} level={props.level}>
      {props.groups.map(({ names, line }) => (
        <GroupedRow
          key={names[0]}
          title={names.join(", ")}
          // A host name gets no inserted hyphen: the row hyphenates its words, an address is not one.
          meta={
            <span className="hyphens-manual">
              <SourceRef line={line ?? unknown} link={props.link} plain={unlinked} />
            </span>
          }
        />
      ))}
    </GroupedList>
  );
}

/**
 * The names it is also sold as, then the rows of the species link and the trade-name proposals. While no name has a source
 * the names are one muted line; with one they are a section of their own (US-VAR-01).
 */
function NamesAndRows({
  species,
  tab,
  tradeNames,
  link,
  level,
}: {
  species: SpeciesView;
  tab: PageTab;
  tradeNames: TradeNameSlot | undefined;
  link: SpeciesParts["sourceLink"];
  level: 2 | 3;
}) {
  const names = species.tradeNames ?? [];
  const groups = tradeNameGroups(species);
  const sourced = groups.some((group) => group.line !== null);
  const parent = species.parentSpecies;
  const rows = Boolean(parent || tradeNames);
  return (
    <>
      {!sourced && names.length > 0 && (
        <p className="m-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {t("cultivar.soldAs", { names: names.join(", ") })}
        </p>
      )}
      {(sourced || rows) && (
        <PageSections>
          {sourced && <SourcedNames groups={groups} link={link} level={level} />}
          {rows && <LinkedRows parent={parent} tab={tab} tradeNames={tradeNames} />}
        </PageSections>
      )}
    </>
  );
}

/**
 * What a cultivar entry adds to its species page (US-VAR-01): the names of the entries merged into it (US-VAR-03), the
 * names it is also sold as, the link to its species, in the tab the page stands in, and the trade-name proposals. Nothing
 * for a species entry. `embedded` is the side pane, where the species name is an h2.
 */
export function CultivarInfo({
  species,
  tab = "discover",
  tradeNames,
  parts,
  embedded,
}: {
  species: SpeciesView;
  tab?: PageTab | undefined;
  tradeNames?: TradeNameSlot | undefined;
  parts?: SpeciesParts | undefined;
  embedded?: boolean | undefined;
}) {
  const { formerNames, tradeNames: names = [], parentSpecies } = species;
  if (!formerNames?.length && names.length === 0 && !parentSpecies && !tradeNames) return null;
  return (
    <Stack dense>
      <FormerNames names={formerNames} />
      <NamesAndRows
        species={species}
        tab={tab}
        tradeNames={tradeNames}
        link={parts?.sourceLink}
        level={embedded ? 3 : 2}
      />
    </Stack>
  );
}
