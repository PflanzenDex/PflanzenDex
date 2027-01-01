import type { ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { pushedPageLink, type PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { FormerNames } from "@/shared/species-name/species-name.former";
import type { SpeciesView } from "../../species-api";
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
 * What a cultivar entry adds to its species page (US-VAR-01): the names of the entries merged into it (US-VAR-03), the
 * names it is also sold as, the link to its species, in the tab the page stands in, and the trade-name proposals. Nothing
 * for a species entry.
 */
export function CultivarInfo({
  species,
  tab = "discover",
  tradeNames,
}: {
  species: SpeciesView;
  tab?: PageTab | undefined;
  tradeNames?: TradeNameSlot | undefined;
}) {
  const names = species.tradeNames ?? [];
  const parent = species.parentSpecies;
  if (names.length === 0 && !species.formerNames?.length && !parent && !tradeNames) return null;
  return (
    <Stack dense>
      <FormerNames names={species.formerNames} />
      {names.length > 0 && (
        <p className="m-0 text-sm text-muted-foreground">
          {t("cultivar.soldAs", { names: names.join(", ") })}
        </p>
      )}
      {(parent || tradeNames) && <LinkedRows parent={parent} tab={tab} tradeNames={tradeNames} />}
    </Stack>
  );
}
