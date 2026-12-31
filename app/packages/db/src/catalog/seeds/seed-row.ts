// The row rules of a seed file (catalog-seed-format.md: "Rows", "Latin name"). A row that breaks one rule is refused with
// the rule's name; the source rules are in seed-source.ts and the file-level rules (order, duplicates, links) in seed-check.ts.
import { parseLatin } from "@pflanzendex/core";
import { nameKey } from "./name-key.ts";
import { ROW_KEYS, type SeedRow } from "./seed-types.ts";
import {
  isRecord,
  isText,
  isTextList,
  problem,
  sameKeys,
  type Loose,
  type Problem,
} from "./seed-problem.ts";
import { checkSources } from "./seed-source.ts";

const QUOTE_CHARS = /['‘’"“”„]/u;
const ADDITION = /^(?:var|subvar|subsp|ssp|f|fo|forma|cv)\.?$/iu;
const HYBRID = /^(?:x|×|\+)$/iu;

const isNullableText = (v: unknown, max: number): boolean => v === null || isText(v, max);
const isGbifKey = (v: unknown): boolean =>
  v === null || (typeof v === "number" && Number.isSafeInteger(v) && v > 0);

/** A Latin name in normal form: `Genus epithet`, optionally with a cultivar; no addition and no hybrid sign (DM-BES-01). */
export function isNormalLatin(text: unknown): text is string {
  if (typeof text !== "string") return false;
  const parsed = parseLatin(text);
  const words = text.split(" ");
  return (
    parsed !== null &&
    parsed.display === text &&
    !words.some((w) => ADDITION.test(w) || HYBRID.test(w))
  );
}

/** A species name in normal form: `Genus epithet`, two words, no cultivar (DM-BES-01). */
function isSpeciesName(text: unknown): text is string {
  if (!isNormalLatin(text)) return false;
  const parsed = parseLatin(text);
  return parsed !== null && parsed.cultivar === null && parsed.epithet !== null;
}

/** A cultivar name without quotes: 1 to 60 characters, no quote character, single spaces only (DM-BES-01). */
const isCultivarText = (c: unknown): c is string =>
  typeof c === "string" &&
  c.length >= 1 &&
  c.length <= 60 &&
  !QUOTE_CHARS.test(c) &&
  c === c.trim() &&
  !c.includes("  ");

function checkSynonyms(r: Loose): Problem[] {
  const syn = r.synonyms;
  if (!Array.isArray(syn) || !syn.every((s) => isSpeciesName(s))) {
    return [problem("name", "synonyms are species names in normal form")];
  }
  const keys = (syn as string[]).map(nameKey);
  if (new Set(keys).size !== keys.length || keys.includes(nameKey(String(r.latin)))) {
    return [problem("synonym", "a synonym is listed once and is not the Latin name of the row")];
  }
  return [];
}

function checkSpecies(r: Loose): Problem[] {
  const problems: Problem[] = [];
  if (!isSpeciesName(r.latin)) {
    problems.push(
      problem(
        "name",
        `latin "${String(r.latin)}" is not a species name in normal form (Genus epithet)`,
      ),
    );
  }
  if (r.species !== null || r.cultivar !== null)
    problems.push(problem("row", "a species row has species and cultivar null"));
  if (!Array.isArray(r.tradeNames) || r.tradeNames.length > 0) {
    problems.push(problem("row", "a species row has no trade names"));
  }
  return [...problems, ...checkSynonyms(r)];
}

/** A genus name: one capitalised word (DM-BES-01). A cultivar without a species names its genus alone. */
const isGenusName = (text: unknown): text is string =>
  typeof text === "string" && /^[A-Z][a-z]+$/.test(text);

function checkCultivar(r: Loose): Problem[] {
  const problems: Problem[] = [];
  // A cultivar without a species (a hybrid, owner decision 2026-12-31) is written `Genus 'Cultivar'`: its genus is the head.
  const noSpecies = r.species === null;
  const head = noSpecies ? (String(r.latin).split(" ")[0] ?? "") : String(r.species);
  const headOk = noSpecies ? isGenusName(head) : isSpeciesName(r.species);
  if (!headOk)
    problems.push(
      problem(
        "name",
        noSpecies
          ? "the genus of a cultivar without species is one capitalised word"
          : "species is the Latin name of a species row in normal form",
      ),
    );
  if (!isCultivarText(r.cultivar)) {
    problems.push(
      problem("name", "cultivar is 1 to 60 characters, no quote character, single spaces"),
    );
  } else if (headOk && r.latin !== `${head} '${r.cultivar}'`) {
    problems.push(
      problem(
        "name",
        "latin is species, a space, a straight quote, the cultivar and a straight quote",
      ),
    );
  }
  if (r.familyLatin !== null || r.familyGerman !== null || r.gbifAcceptedKey !== null) {
    problems.push(problem("row", "a cultivar row has no family and no GBIF key of its own"));
  }
  if (!Array.isArray(r.synonyms) || r.synonyms.length > 0)
    problems.push(problem("row", "a cultivar row has no synonyms"));
  return problems;
}

function checkTradeNames(r: Loose): Problem[] {
  if (!isTextList(r.tradeNames, 160))
    return [problem("value", "tradeNames is a list of 1 to 160 characters per name")];
  const keys = r.tradeNames.map(nameKey);
  if (keys.some((k) => k === "") || new Set(keys).size !== keys.length) {
    return [problem("trade-name", "a trade name has a name key and is listed once in its row")];
  }
  return [];
}

function checkValues(r: Loose): Problem[] {
  const problems: Problem[] = [];
  for (const k of ["german", "english", "familyLatin", "familyGerman"]) {
    if (!isNullableText(r[k], 120))
      problems.push(problem("value", `${k} is null or 1 to 120 characters`));
  }
  if (!isGbifKey(r.gbifAcceptedKey))
    problems.push(problem("value", "gbifAcceptedKey is null or a positive integer"));
  return [...problems, ...checkTradeNames(r)];
}

function checkKind(r: Loose): Problem[] {
  if (r.kind === "species") return checkSpecies(r);
  if (r.kind === "cultivar") return checkCultivar(r);
  return [problem("row", 'kind is "species" or "cultivar"')];
}

/** Checks one row of a seed file. `row` is returned only when no rule fails (the types of the row then hold). */
export function checkRow(
  raw: unknown,
  today: string,
): { row: SeedRow | null; problems: Problem[] } {
  if (!isRecord(raw) || !sameKeys(raw, ROW_KEYS)) {
    return {
      row: null,
      problems: [problem("row", `a row has the keys ${ROW_KEYS.join(", ")} and no other`)],
    };
  }
  const problems = [...checkKind(raw), ...checkValues(raw), ...checkSources(raw, today)];
  return { row: problems.length === 0 ? (raw as unknown as SeedRow) : null, problems };
}
