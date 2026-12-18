// The seed check of the whole folder (FR-BES-29, catalog-seed-format.md "Rules of a file"): the file names and versions,
// the row rules of every file, then the rules that look at several rows or files: order, duplicates, synonyms, species
// links and trade names. The runner refuses to start on any finding; the CI test runs the same function on the folder.
import { parseCareFile } from "./care/care-file.ts";
import type { CareSeedFile } from "./care/care-types.ts";
import { nameKey } from "./name-key.ts";
import { parseSeedFile } from "./seed-file.ts";
import { checksumOf, isKebab, SEED_FILE_NAME, type SeedText } from "./seed-folder.ts";
import type { SeedFile, SeedIssue, SeedRow } from "./seed-types.ts";

/** The seeds that passed the check: the V seeds and the care seeds (FR-BES-30), each in version order; every finding. */
export interface CheckedFolder {
  readonly seeds: readonly SeedFile[];
  readonly care: readonly CareSeedFile[];
  readonly issues: readonly SeedIssue[];
}

/** A named file of the folder: its series letter (`V` or `C`) and its version within the series. */
interface NamedFile {
  readonly file: SeedText;
  readonly series: string;
  readonly version: number;
}

const at = (file: string, row: number, rule: string, message: string): SeedIssue => ({
  file,
  row,
  rule,
  message,
});

/** Rules 2 to 6 of one file: sort, duplicate name keys, GBIF keys, synonyms and the species of a cultivar. */
function fileRules(seed: SeedFile, knownSpecies: ReadonlySet<string>): SeedIssue[] {
  const issues: SeedIssue[] = [];
  const keys = seed.rows.map((r) => nameKey(r.latin));
  const first = new Map<string, number>();
  keys.forEach((k, i) => {
    if (i > 0 && k < (keys[i - 1] ?? "")) {
      issues.push(
        at(seed.name, i + 1, "sort", `the name key "${k}" is before the key of row ${i}`),
      );
    }
    const earlier = first.get(k);
    if (earlier === undefined) first.set(k, i);
    else
      issues.push(
        at(seed.name, i + 1, "duplicate", `the name key "${k}" is the key of row ${earlier + 1}`),
      );
  });
  const gbif = new Map<number, number>();
  seed.rows.forEach((r, i) => {
    if (r.kind !== "species" || r.gbifAcceptedKey === null) return;
    const earlier = gbif.get(r.gbifAcceptedKey);
    if (earlier === undefined) gbif.set(r.gbifAcceptedKey, i);
    else
      issues.push(
        at(
          seed.name,
          i + 1,
          "gbif-key",
          `GBIF key ${r.gbifAcceptedKey} is also in row ${earlier + 1}`,
        ),
      );
  });
  const speciesKeys = new Set(
    seed.rows.filter((r) => r.kind === "species").map((r) => nameKey(r.latin)),
  );
  const link: LinkContext = { file: seed.name, rowKeys: first, speciesKeys, knownSpecies };
  seed.rows.forEach((r, i) => issues.push(...rowLinks(link, i, r)));
  return issues;
}

/** What rule 5 and rule 6 of one file compare a row with. */
interface LinkContext {
  readonly file: string;
  readonly rowKeys: ReadonlyMap<string, number>;
  readonly speciesKeys: ReadonlySet<string>;
  readonly knownSpecies: ReadonlySet<string>;
}

/** Rule 5 (a synonym is no row of the file) and rule 6 (the species of a cultivar exists in this or a lower version). */
function rowLinks(link: LinkContext, index: number, r: SeedRow): SeedIssue[] {
  const issues: SeedIssue[] = [];
  for (const synonym of r.synonyms) {
    if (link.rowKeys.has(nameKey(synonym))) {
      issues.push(
        at(link.file, index + 1, "synonym", `the synonym "${synonym}" is the name key of a row`),
      );
    }
  }
  if (r.kind === "cultivar" && r.species !== null) {
    const parent = nameKey(r.species);
    if (!link.speciesKeys.has(parent) && !link.knownSpecies.has(parent)) {
      issues.push(
        at(
          link.file,
          index + 1,
          "species-link",
          `the species "${r.species}" is no species row of this or a lower version`,
        ),
      );
    }
  }
  return issues;
}

/** Rule 7 over the whole folder: a trade name has no name key of any row and is held by one entry only. */
function tradeRules(seeds: readonly SeedFile[]): SeedIssue[] {
  const rowKeys = new Set(seeds.flatMap((s) => s.rows.map((r) => nameKey(r.latin))));
  const holders = new Map<string, string>();
  const issues: SeedIssue[] = [];
  for (const seed of seeds) {
    seed.rows.forEach((r, i) => {
      if (r.kind !== "cultivar") return;
      const own = nameKey(r.latin);
      for (const trade of r.tradeNames) {
        const key = nameKey(trade);
        const holder = holders.get(key);
        if (rowKeys.has(key) || (holder !== undefined && holder !== own)) {
          issues.push(
            at(
              seed.name,
              i + 1,
              "trade-name",
              `the trade name "${trade}" is a name of another row or entry`,
            ),
          );
        } else {
          holders.set(key, own);
        }
      }
    });
  }
  return issues;
}

/** Rule 1 for the names and versions: one file per series and version, each name `V<nnn>__<name>.json` or `C<nnn>__<name>.json`. */
function namedFiles(files: readonly SeedText[]): { named: NamedFile[]; issues: SeedIssue[] } {
  const issues: SeedIssue[] = [];
  const named: NamedFile[] = [];
  const versions = new Map<string, string>();
  for (const file of files) {
    const match = SEED_FILE_NAME.exec(file.name);
    if (!match || !isKebab(match[3] ?? "") || file.content === null) {
      issues.push(
        at(
          file.name,
          0,
          "name",
          "a seed file is named V<nnn>__<kebab-name>.json or C<nnn>__<kebab-name>.json and is a regular file",
        ),
      );
      continue;
    }
    const series = match[1] ?? "";
    const version = Number(match[2]);
    const key = `${series}${version}`;
    const other = versions.get(key);
    if (other !== undefined)
      issues.push(at(file.name, 0, "version", `version ${key} is also in ${other}`));
    versions.set(key, file.name);
    named.push({ file, series, version });
  }
  return { named, issues };
}

/** The series, then the version: the V seeds come before the care seeds (FR-BES-30). */
const inSeriesOrder = (a: NamedFile, b: NamedFile): number =>
  a.series === b.series ? a.version - b.version : a.series < b.series ? -1 : 1;

/** Checks the seed folder: the files, then each seed (rule 1 to 7). Seeds come back in series and version order. */
export function checkSeedFolder(files: readonly SeedText[], today: string): CheckedFolder {
  const { named, issues: nameIssues } = namedFiles(files);
  const issues: SeedIssue[] = [...nameIssues];
  const seeds: SeedFile[] = [];
  const care: CareSeedFile[] = [];
  for (const { file, series, version } of [...named].sort(inSeriesOrder)) {
    const content = file.content ?? "";
    if (series === "C") {
      const parsed = parseCareFile(file.name, content, today);
      issues.push(...parsed.issues);
      care.push({ name: file.name, version, checksum: checksumOf(content), rows: parsed.rows });
      continue;
    }
    const parsed = parseSeedFile(file.name, content, today);
    issues.push(...parsed.issues);
    seeds.push({ name: file.name, version, checksum: checksumOf(content), rows: parsed.rows });
  }
  const known = new Set<string>();
  for (const seed of seeds) {
    issues.push(...fileRules(seed, known));
    for (const r of seed.rows) if (r.kind === "species") known.add(nameKey(r.latin));
  }
  issues.push(...tradeRules(seeds));
  return { seeds, care, issues };
}
