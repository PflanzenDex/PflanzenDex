import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { pushedPageLink, type PageTab } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { FormerNames } from "@/shared/species-name/species-name.former";
import type { SpeciesView } from "../../species-api";
import table from "../profile-view.de.json";

const t = texts(table);

/**
 * What a cultivar entry adds to its species page (US-VAR-01): the names of the entries merged into it (US-VAR-03), the
 * names it is also sold as and the link to its species, in the tab the page stands in. Nothing for a species entry.
 */
export function CultivarInfo({ species, tab }: { species: SpeciesView; tab: PageTab }) {
  const names = species.tradeNames ?? [];
  const parent = species.parentSpecies;
  if (names.length === 0 && !species.formerNames?.length && !parent) return null;
  const link = parent ? pushedPageLink(tab, "species", parent.id) : null;
  return (
    <Stack dense>
      <FormerNames names={species.formerNames} />
      {names.length > 0 && (
        <p className="m-0 text-sm text-muted-foreground">
          {t("cultivar.soldAs", { names: names.join(", ") })}
        </p>
      )}
      {parent && link && (
        <GroupedList>
          <GroupedRow
            to={link.to}
            linkState={link.state}
            title={t("cultivar.species")}
            value={<i className={SCIENTIFIC}>{parent.latinName}</i>}
          />
        </GroupedList>
      )}
    </Stack>
  );
}
