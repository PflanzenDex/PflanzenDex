// The source rules of a seed row (catalog-seed-format.md, "Sources"): every set value has one source with its link, its
// license and the day it was read; a list value has one source per list of items.
import {
  CITED_SOURCES,
  E25_SOURCES,
  FACTS_ONLY_LICENSE,
  LIST_VALUE_KEYS,
  SEED_LICENSES,
  SEED_SOURCE_HOSTS,
  SINGLE_VALUE_KEYS,
  type SeedSourceName,
} from "./seed-types.ts";
import {
  isRecord,
  isTextList,
  problem,
  sameKeys,
  type Loose,
  type Problem,
} from "./seed-problem.ts";

const SOURCE_KEYS = ["source", "url", "license", "retrievedOn"] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

const isListKey = (k: string): k is (typeof LIST_VALUE_KEYS)[number] =>
  (LIST_VALUE_KEYS as readonly string[]).includes(k);

/** A calendar day `YYYY-MM-DD` that exists and is not after the day of the check (catalog-seed-format.md, "Sources"). */
function isDay(text: unknown, today: string): boolean {
  if (typeof text !== "string" || !DAY.test(text)) return false;
  const [y = NaN, m = NaN, day = NaN] = text.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, day));
  return (
    d.getUTCFullYear() === y && d.getUTCMonth() === m - 1 && d.getUTCDate() === day && text <= today
  );
}

/** An https link whose host fits the source (the table of "Sources"); no user name, no password, at most 2000 characters. */
function isSourceUrl(url: unknown, source: SeedSourceName): boolean {
  if (typeof url !== "string" || url.length > 2000) return false;
  try {
    const u = new URL(url);
    const hosts: readonly string[] = SEED_SOURCE_HOSTS[source];
    return (
      u.protocol === "https:" &&
      u.username === "" &&
      u.password === "" &&
      hosts.includes(u.hostname)
    );
  } catch {
    return false;
  }
}

/** The sources a value may cite (ADR 0026): E-25 for species and care rows; a cultivar also takes the cited kinds, a shop only for a trade name. */
export function allowedSources(cultivar: boolean, key: string): readonly SeedSourceName[] {
  if (!cultivar) return E25_SOURCES;
  const cited = key === "tradeNames" ? CITED_SOURCES : CITED_SOURCES.filter((s) => s !== "shop");
  return [...E25_SOURCES, ...cited];
}

/** "a, b or c": the list of allowed sources in the text of a refusal. */
function sourceList(names: readonly string[]): string {
  const last = names[names.length - 1] ?? "";
  return names.length < 2 ? last : `${names.slice(0, -1).join(", ")} or ${last}`;
}

const isCited = (source: string): boolean => (CITED_SOURCES as readonly string[]).includes(source);

/** A cited kind has the license facts-only and no other kind has it (FR-BES-29). */
function licenseOk(source: string, license: unknown): boolean {
  if (isCited(source)) return license === FACTS_ONLY_LICENSE;
  return typeof license === "string" && SEED_LICENSES.includes(license);
}

/** The day of the check and the kinds a value may cite (`allowed`, see `allowedSources`; the default is the E-25 sources). */
export interface SourceRules {
  today: string;
  allowed?: readonly SeedSourceName[];
}

/**
 * The rules of one source object (its keys, kind, host, license and day); a list source also has its `items`.
 */
export function checkSource(
  name: string,
  s: unknown,
  list: boolean,
  { today, allowed = E25_SOURCES }: SourceRules,
): Problem[] {
  const keys: readonly string[] = list ? [...SOURCE_KEYS, "items"] : SOURCE_KEYS;
  if (!isRecord(s) || !sameKeys(s, keys)) {
    return [problem("source", `${name}: a source has the keys ${keys.join(", ")} and no other`)];
  }
  const problems: Problem[] = [];
  const source = String(s.source);
  if (!(allowed as readonly string[]).includes(source)) {
    problems.push(problem("source", `${name}: source is ${sourceList(allowed)}`));
  } else if (!isSourceUrl(s.url, source as SeedSourceName)) {
    problems.push(problem("source", `${name}: url is an https link on a host of ${source}`));
  }
  if (!licenseOk(source, s.license)) {
    const text = isCited(source) ? FACTS_ONLY_LICENSE : `one of ${SEED_LICENSES.join(", ")}`;
    problems.push(problem("source", `${name}: license is ${text}`));
  }
  if (!isDay(s.retrievedOn, today))
    problems.push(problem("source", `${name}: retrievedOn is a day not after the check`));
  if (list && !(Array.isArray(s.items) && s.items.length > 0 && isTextList(s.items, 160))) {
    problems.push(problem("source", `${name}: items is a non-empty list of names`));
  }
  return problems;
}

function checkListSources(
  name: string,
  items: readonly string[],
  sources: unknown,
  { today, allowed = E25_SOURCES }: SourceRules,
): Problem[] {
  if (!Array.isArray(sources) || sources.length === 0) {
    return [problem("source", `${name}: a list value needs an array of sources`)];
  }
  const problems = sources.flatMap((s) => checkSource(name, s, true, { today, allowed }));
  const covered = new Set<string>();
  for (const s of sources) {
    if (isRecord(s) && Array.isArray(s.items)) {
      for (const i of s.items) if (typeof i === "string") covered.add(i);
    }
  }
  for (const i of covered) {
    if (!items.includes(i))
      problems.push(problem("source", `${name}: item "${i}" is not in the list`));
  }
  for (const i of items) {
    if (!covered.has(i)) problems.push(problem("source", `${name}: item "${i}" has no source`));
  }
  return problems;
}

/** The values a row sets: each one needs its source, every other value has no source key (catalog-seed-format.md). */
function expectedSourceKeys(r: Loose): string[] {
  return [
    "latin",
    ...SINGLE_VALUE_KEYS.filter((k) => r[k] !== null && r[k] !== undefined),
    ...LIST_VALUE_KEYS.filter((k) => Array.isArray(r[k]) && (r[k] as unknown[]).length > 0),
  ];
}

function checkValueSource(
  key: string,
  r: Loose,
  s: unknown,
  { today, cultivar }: { today: string; cultivar: boolean },
): Problem[] {
  const allowed = allowedSources(cultivar, key);
  if (isListKey(key)) {
    return checkListSources(key, (r[key] as string[]) ?? [], s, { today, allowed });
  }
  return checkSource(key, s, false, { today, allowed });
}

/** The `sources` object of a row: exactly one source for each value the row sets, none for any other. */
export function checkSources(r: Loose, today: string): Problem[] {
  if (!isRecord(r.sources)) return [problem("source", "sources is an object")];
  const sources = r.sources;
  const expected = expectedSourceKeys(r);
  const cultivar = r.kind === "cultivar";
  const problems: Problem[] = [];
  for (const k of Object.keys(sources)) {
    if (!expected.includes(k))
      problems.push(problem("source", `${k}: a value that is not set has no source`));
  }
  for (const k of expected) {
    if (!Object.hasOwn(sources, k))
      problems.push(problem("source", `${k}: a set value needs its source`));
    else problems.push(...checkValueSource(k, r, sources[k], { today, cultivar }));
  }
  return problems;
}
