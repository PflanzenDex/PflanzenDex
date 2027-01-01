import type { ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { pushedPageLink, type PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { FormerNames } from "@/shared/species-name/species-name.former";
import type { SpeciesView } from "../../species-api";
import { SourceText } from "../origin-tab/origin-tab";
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
 * The names it is also sold as (US-VAR-01). Without any source they are one line. As soon as one name has a source, each
 * source stands under its names, and the names without one get "unbekannt" (P-08).
 */
function SoldAs({ groups, link }: { groups: NameGroup[]; link: SpeciesParts["sourceLink"] }) {
  const sourced = groups.some((group) => group.line !== null);
  const unknown = { name: t("source.unknown"), href: null };
  return (
    <div className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
      <Stack>
        {groups.map(({ names, line }) => (
          <TextPair key={names[0]}>
            <p className="m-0">{t("cultivar.soldAs", { names: names.join(", ") })}</p>
            {sourced && <SourceText line={line ?? unknown} link={link} />}
          </TextPair>
        ))}
      </Stack>
    </div>
  );
}

/**
 * What a cultivar entry adds to its species page (US-VAR-01): the names of the entries merged into it (US-VAR-03), the
 * names it is also sold as with their sources, the link to its species, in the tab the page stands in, and the trade-name
 * proposals. Nothing for a species entry.
 */
export function CultivarInfo({
  species,
  tab = "discover",
  tradeNames,
  parts,
}: {
  species: SpeciesView;
  tab?: PageTab | undefined;
  tradeNames?: TradeNameSlot | undefined;
  parts?: SpeciesParts | undefined;
}) {
  const groups = tradeNameGroups(species);
  const parent = species.parentSpecies;
  if (groups.length === 0 && !species.formerNames?.length && !parent && !tradeNames) return null;
  return (
    <Stack dense>
      <FormerNames names={species.formerNames} />
      {groups.length > 0 && <SoldAs groups={groups} link={parts?.sourceLink} />}
      {(parent || tradeNames) && <LinkedRows parent={parent} tab={tab} tradeNames={tradeNames} />}
    </Stack>
  );
}
