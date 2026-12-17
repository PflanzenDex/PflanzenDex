// Stage 6, output (TE-12, #2967): the normalized catalog (JSON, schema catalog-normalized/1) and the report (JSON, and a short
// markdown for reading). Both are written as text; the writer of the seed file (#2968) reads the normalized catalog.
import type { Collected, CollectSkip, ListPage } from "../collect/collect.ts";
import type { ItemRef } from "../collect/wikidata.ts";
import type { MatchRun, Skip } from "../resolve/match.ts";
import type { CultivarRun } from "../resolve/cultivars.ts";
import type {
  CultivarOut,
  Deduped,
  FoldRecord,
  SpeciesRow,
  StartDuplicate,
} from "../rows/row-types.ts";

export const NORMALIZED_SCHEMA = "catalog-normalized/1";
export const REPORT_SCHEMA = "catalog-generate-report/1";

export interface NormalizedCatalog {
  readonly schema: typeof NORMALIZED_SCHEMA;
  readonly generatedAt: string;
  readonly species: readonly SpeciesRow[];
  readonly cultivars: readonly CultivarOut[];
}

export interface GenerateReport {
  readonly schema: typeof REPORT_SCHEMA;
  readonly generatedAt: string;
  readonly houseplant: ItemRef;
  readonly lists: readonly ListPage[];
  readonly counts: {
    readonly candidates: number;
    readonly collectSkipped: number;
    readonly matched: number;
    readonly speciesRows: number;
    readonly synonymsFolded: number;
    readonly sameNameKeyFolded: number;
    readonly duplicatesOfStart: number;
    readonly startListNames: number;
    readonly startListMatched: number;
    readonly cultivarsExamined: number;
    readonly cultivarRows: number;
    readonly cultivarFolded: number;
    readonly cultivarUnlinked: number;
  };
  readonly skippedByReason: Readonly<Record<string, number>>;
  readonly skipped: readonly Skip[];
  readonly unresolved: readonly string[];
  readonly collectSkipped: readonly CollectSkip[];
  readonly cultivarSkippedByReason: Readonly<Record<string, number>>;
  readonly synonymsFolded: readonly FoldRecord[];
  readonly duplicatesOfStart: readonly StartDuplicate[];
  readonly cultivarUnlinked: readonly string[];
}

export interface ReportInput {
  readonly generatedAt: string;
  readonly collected: Collected;
  readonly match: MatchRun;
  readonly startMatch: MatchRun;
  readonly startListNames: number;
  readonly cultivars: CultivarRun;
  readonly deduped: Deduped;
}

const countBy = <T>(items: readonly T[], key: (t: T) => string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1;
  return out;
};

export function normalizedCatalog(input: ReportInput): NormalizedCatalog {
  return {
    schema: NORMALIZED_SCHEMA,
    generatedAt: input.generatedAt,
    species: input.deduped.species,
    cultivars: input.deduped.cultivars,
  };
}

export function buildReport(input: ReportInput): GenerateReport {
  const { deduped, match, cultivars, collected } = input;
  return {
    schema: REPORT_SCHEMA,
    generatedAt: input.generatedAt,
    houseplant: collected.houseplant,
    lists: collected.lists,
    counts: {
      candidates: collected.candidates.length,
      collectSkipped: collected.skipped.length,
      matched: match.matched.length,
      speciesRows: deduped.species.length,
      synonymsFolded: deduped.folded.filter((f) => f.reason === "same-gbif-key").length,
      sameNameKeyFolded: deduped.folded.filter((f) => f.reason === "same-name-key").length,
      duplicatesOfStart: deduped.duplicatesOfStart.length,
      startListNames: input.startListNames,
      startListMatched: input.startMatch.matched.length,
      cultivarsExamined: cultivars.examined,
      cultivarRows: deduped.cultivars.length,
      cultivarFolded: deduped.cultivarFolded.length,
      cultivarUnlinked: deduped.cultivarUnlinked.length,
    },
    skippedByReason: countBy(match.skipped, (s) => s.reason),
    skipped: match.skipped,
    unresolved: match.skipped.filter((s) => s.reason === "unresolved").map((s) => s.candidate),
    collectSkipped: collected.skipped,
    cultivarSkippedByReason: countBy(cultivars.skipped, (s) => s.reason),
    synonymsFolded: deduped.folded,
    duplicatesOfStart: deduped.duplicatesOfStart,
    cultivarUnlinked: deduped.cultivarUnlinked,
  };
}

const row = (label: string, value: number | string): string => `| ${label} | ${value} |`;

const reasonTable = (counts: Readonly<Record<string, number>>): string[] =>
  Object.entries(counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([reason, n]) => row(reason, n));

/** The report for reading: counts, the skipped names with their reasons, the folds and the start-list duplicates. */
export function renderMarkdown(report: GenerateReport): string {
  const c = report.counts;
  const lines = [
    `# Catalog generation report (${report.schema})`,
    "",
    `Generated: ${report.generatedAt}. Houseplant item: ${report.houseplant.id} (${report.houseplant.url}).`,
    "",
    "## Counts",
    "",
    "| Count | Value |",
    "| --- | --- |",
    row("candidates", c.candidates),
    row("collect skipped (no Latin name)", c.collectSkipped),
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
    ...report.lists.map((l) => `- ${l.lang}:${l.title} (${l.links} links, ${l.url})`),
    "",
  ];
  return lines.join("\n");
}
