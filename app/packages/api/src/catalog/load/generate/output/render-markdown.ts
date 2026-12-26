// The report for reading (TE-12, #2967): the counts, the reasons, the per-source counts and the weak links, as markdown.
import type { GenerateReport } from "./render.ts";

const row = (label: string, value: number | string): string => `| ${label} | ${value} |`;

const reasonTable = (counts: Readonly<Record<string, number>>): string[] =>
  Object.entries(counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([reason, n]) => row(reason, n));

/** One tier of the pool cap: eligible / kept / cut in one cell. */
const tierRow = (label: string, t: GenerateReport["pool"]["tiers"]["1"]): string =>
  row(label, `${t.eligible} / ${t.kept} / ${t.cut}`);

/** The counts of the run, one row each. */
const countsSection = (report: GenerateReport): string[] => {
  const c = report.counts;
  const p = report.pool;
  return [
    "## Counts",
    "",
    "| Count | Value |",
    "| --- | --- |",
    row("candidates (kept: a houseplant source lists them)", c.candidates),
    row("pool limit (species counted toward it)", p.limit),
    row("pool eligible (accepted, start-list duplicates not counted)", p.eligible),
    row("pool start-list duplicates (kept outside the limit)", p.startDuplicates),
    row("pool species kept (counted up to the limit, plus start-list duplicates)", p.keptSpecies),
    row("pool species cut (listed in catalog-cut-off.json)", p.cutSpecies),
    row("pool names kept (go on to names and cultivars)", p.keptNames),
    tierRow("tier 1, explicit lists (eligible / kept / cut)", p.tiers["1"]),
    tierRow("tier 2, German article (eligible / kept / cut)", p.tiers["2"]),
    tierRow("tier 3, rest of the houseplant scope (eligible / kept / cut)", p.tiers["3"]),
    row("collect skipped (see the reasons below)", c.collectSkipped),
    row("matched by GBIF (accepted species)", c.matched),
    row("species rows", c.speciesRows),
    row("synonyms folded (same GBIF key)", c.synonymsFolded),
    row("folded by same name key", c.sameNameKeyFolded),
    row("duplicates of the start list", c.duplicatesOfStart),
    row("start list names (GBIF matched)", `${c.startListNames} (${c.startListMatched})`),
    row("cultivar items examined", c.cultivarsExamined),
    row("cultivar rows", c.cultivarRows),
    row("cultivars folded", c.cultivarFolded),
    row("cultivars without a species in the output", c.cultivarUnlinked),
    "",
  ];
};

/** The collect sources: the skips by reason, the species by listing and the German family names by feed. */
const sourcesSection = (report: GenerateReport): string[] => {
  const fam = report.familyBySource;
  return [
    "## Collect skipped by reason",
    "",
    "| Reason | Count |",
    "| --- | --- |",
    ...reasonTable(report.collectSkippedByReason),
    "",
    "## Species by collect source (role, wiki, kind: title)",
    "",
    "| Source | Species |",
    "| --- | --- |",
    ...reasonTable(report.speciesByListing),
    "",
    "## German family names by source",
    "",
    "| Source | Species |",
    "| --- | --- |",
    row("Wikidata label or P1843 de (CC0)", fam.wikidata),
    row("de Wikipedia article title (CC BY-SA 4.0)", fam.wikipedia),
    row("none found (null)", fam.none),
    "",
  ];
};

/** What needs a look: the skips, the cultivar links, the weak links, the unresolved names and the folds. */
const reviewSection = (report: GenerateReport): string[] => [
  "## Skipped candidates by reason",
  "",
  "| Reason | Count |",
  "| --- | --- |",
  ...reasonTable(report.skippedByReason),
  "",
  "## Cultivar items skipped by reason",
  "",
  "| Reason | Count |",
  "| --- | --- |",
  ...reasonTable(report.cultivarSkippedByReason),
  "",
  "## Cultivar rows by link to the species",
  "",
  "| Link | Rows |",
  "| --- | --- |",
  ...reasonTable(report.cultivarsByLink),
  "",
  `## Weak species links, for review (${report.weakLinks.length})`,
  "",
  "Named only by a quoted line in the species article (the variegation marker is line-level):",
  "",
  ...report.weakLinks.map((w) => `- ${w.name} (species: ${w.species}; article: ${w.article})`),
  "",
  `## Unresolved names (${report.unresolved.length})`,
  "",
  ...report.unresolved.map((name) => `- ${name}`),
  "",
  `## Synonyms folded (${report.synonymsFolded.length})`,
  "",
  ...report.synonymsFolded.map((f) => `- ${f.folded} -> ${f.target} (${f.reason})`),
  "",
  `## Duplicates of the start list (${report.duplicatesOfStart.length})`,
  "",
  ...report.duplicatesOfStart.map(
    (d) => `- ${d.name} (${d.via}; candidates: ${d.candidates.join(", ")})`,
  ),
  "",
  "## Lists read",
  "",
  ...report.lists.map(
    (l) => `- ${l.lang}:${l.title} (${l.role}, ${l.kind}, ${l.links} links, ${l.url})`,
  ),
  "",
];

/** The report for reading: counts, the skipped names with their reasons, the sources, the folds and the start-list duplicates. */
export function renderMarkdown(report: GenerateReport): string {
  const header = [
    `# Catalog generation report (${report.schema})`,
    "",
    `Generated: ${report.generatedAt}. Houseplant item: ${report.houseplant.id} (${report.houseplant.url}).`,
    "",
  ];
  return [
    ...header,
    ...countsSection(report),
    ...sourcesSection(report),
    ...reviewSection(report),
  ].join("\n");
}
