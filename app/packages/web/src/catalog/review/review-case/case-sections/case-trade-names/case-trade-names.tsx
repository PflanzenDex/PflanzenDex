import type { ReviewEntry, ReviewTradeName, Species } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import { SourceRef } from "../../../../profile-view/origin-tab/origin-tab";
import { tradeNameGroups, type NameGroup } from "../../../../profile-view/origin-tab/sources";
import type { SpeciesParts } from "../../../../profile-view/species-parts";
import profile from "../../../../profile-view/profile-view.de.json";
import table from "./case-trade-names.de.json";

const t = texts(table);
/** The heading and "unbekannt" are the words of the species page, so one thing has one name (SG-COPY-03). */
const shared = texts(profile);

type SourceLink = SpeciesParts["sourceLink"];

/** One row: the names of one source that were listed under one Latin name; `null` when they never came from another. */
type OriginGroup = NameGroup & { readonly fromName: string | null };

/** The names by the Latin name they come from, then by source, so names of different origin are never one row. */
function originGroups(species: Species, names: readonly ReviewTradeName[]): OriginGroup[] {
  return [...new Set(names.map((n) => n.fromName))].flatMap((fromName) => {
    const own = names.filter((n) => n.fromName === fromName);
    const groups = tradeNameGroups({
      ...species,
      tradeNames: own.map((n) => n.name),
      tradeNameSources: own.flatMap((n) => (n.source ? [{ name: n.name, ...n.source }] : [])),
    });
    return groups.map((group) => ({ ...group, fromName }));
  });
}

/** A name without a link takes the 44 px of a source link, so the sources stand alike in every row. */
const unlinked = (name: string) => (
  <span className="inline-flex min-h-11 items-center">{name}</span>
);

/** The source of the row and, for names that a rename kept, the Latin name they were listed under. */
function RowSource({ group, link }: { group: OriginGroup; link: SourceLink }) {
  const line = group.line ?? { name: shared("source.unknown"), href: null };
  return (
    // A host name gets no inserted hyphen: the row hyphenates its words, an address is not one.
    <span className="hyphens-manual">
      <span className="block">
        <SourceRef line={line} link={link} plain={unlinked} />
      </span>
      {group.fromName !== null && (
        <>
          {" "}
          <span className="block">
            {nameInText(
              t("formerly", { name: group.fromName }),
              namedSpecies(group.fromName, null),
            )}
          </span>
        </>
      )}
    </span>
  );
}

/**
 * The trade names of the entry under review with their sources, as the species page shows them (US-VAR-01, FR-BES-14): one
 * row per source, and a name that a rename kept says which Latin name it was listed under. Nothing without a name, and
 * nothing where the reviewer may not read the content of the entry.
 */
export function CaseTradeNames({ entry, link }: { entry: ReviewEntry; link: SourceLink }) {
  const { species, tradeNames } = entry;
  if (species === null || tradeNames.length === 0) return null;
  return (
    <GroupedList label={shared("cultivar.soldAsLabel")}>
      {originGroups(species, tradeNames).map((group) => (
        <GroupedRow
          key={group.names[0]}
          title={group.names.join(", ")}
          meta={<RowSource group={group} link={link} />}
        />
      ))}
    </GroupedList>
  );
}
