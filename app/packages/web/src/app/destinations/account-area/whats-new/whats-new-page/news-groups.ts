import {
  AREAS,
  type Area,
  type NewsEntry,
  type NewsHeading,
  type ParsedLine,
} from "../news-lines.mjs";

/** The lines of one area in one group: the features (rows) and the fixes (one disclosure), each newest first (US-QS-27). */
export type AreaGroup = {
  area: Area;
  features: readonly ParsedLine[];
  fixes: readonly ParsedLine[];
};

/** One group of the page: the unreleased lines or one version, with its areas in the order of `AREAS` (US-QS-27). */
export type VersionGroup = { heading: NewsHeading; areas: readonly AreaGroup[] };

/** The areas of one group's lines: in the order of `AREAS`, an area without lines left out. */
function areasOf(lines: readonly ParsedLine[]): AreaGroup[] {
  return AREAS.flatMap((area) => {
    const own = lines.filter((line) => line.area === area);
    return own.length === 0
      ? []
      : [
          {
            area,
            features: own.filter((line) => line.kind === "feature"),
            fixes: own.filter((line) => line.kind === "fix"),
          },
        ];
  });
}

/**
 * The lines in display order as the page shows them (US-QS-27): a group per version (the unreleased lines first), in it a
 * section per area with the features as rows and the fixes folded into one disclosure. A group starts at an entry that
 * carries a `heading` (`newsEntries` sets it on the first line of each group); a line before the first heading is not
 * possible, so it joins the unreleased group rather than get lost (P-10).
 */
export function groupNews(entries: readonly NewsEntry[]): VersionGroup[] {
  const groups: { heading: NewsHeading; lines: ParsedLine[] }[] = [];
  for (const entry of entries) {
    const { heading, ...line } = entry;
    if (heading !== null) groups.push({ heading, lines: [] });
    else if (groups.length === 0)
      groups.push({ heading: { version: null, date: null }, lines: [] });
    groups[groups.length - 1]?.lines.push(line);
  }
  return groups.map((group) => ({ heading: group.heading, areas: areasOf(group.lines) }));
}
