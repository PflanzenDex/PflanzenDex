// The row rules of a care seed file (catalog-seed-format.md, "Rows of a care seed"): the keys of a row, its Latin name, its
// values (difficulty, watering hint, substrate, dormancy) and one source per value. A light value is refused (P-08).
import { parseLatin } from "@pflanzendex/core";
import { isNormalLatin } from "../seed-row.ts";
import { checkSource } from "../seed-source.ts";
import { isRecord, isText, problem, sameKeys, type Loose, type Problem } from "../seed-problem.ts";
import { CARE_VALUE_KEYS, type CareRow } from "./care-types.ts";

const ROW_KEYS = ["latin", "values", "sources"] as const;
/** Light values of an entry: a care seed never fills them (catalog-seed-format.md; the light zone stays the keeper's). */
const LIGHT_KEYS: readonly string[] = ["lightZone", "lightLevel", "lightDemandLux"];
/** Days of each month; February has 29 days, because a rest period has no year (its day counts as the leap day). */
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTH_DAY = /^(\d{2})-(\d{2})$/u;

/** A month-day `MM-DD` of a day that exists in some year (`02-29` counts). */
export function isMonthDay(text: unknown): boolean {
  if (typeof text !== "string") return false;
  const m = MONTH_DAY.exec(text);
  if (!m) return false;
  const month = Number(m[1]);
  const day = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= (DAYS_IN_MONTH[month - 1] ?? 0);
}

const isValueKey = (k: string): boolean => (CARE_VALUE_KEYS as readonly string[]).includes(k);

/**
 * A care row names one species: a Latin name in normal form with a genus and an epithet. A cultivar
 * (`Genus epithet 'Name'`) is one too; a genus alone is not, because it matches no entry at apply (FR-BES-30, DM-BES-01).
 */
const isCareLatin = (text: unknown): text is string => {
  if (!isNormalLatin(text)) return false;
  const parsed = parseLatin(text);
  return parsed !== null && parsed.epithet !== null;
};

/** The rule of one care value: its type and its range (catalog-seed-format.md, "The keys of values"). */
function checkValue(key: string, v: unknown): Problem[] {
  if (key === "difficulty") {
    return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 3
      ? []
      : [problem("value", "difficulty is 1, 2 or 3")];
  }
  if (key === "dormancy") {
    const ok =
      isRecord(v) && sameKeys(v, ["from", "until"]) && isMonthDay(v.from) && isMonthDay(v.until);
    return ok
      ? []
      : [problem("value", "dormancy is { from, until } with both days in the form MM-DD")];
  }
  return isText(v, 200)
    ? []
    : [problem("value", `${key} is 1 to 200 characters, with no space at the ends`)];
}

/** The keys of `values`: a light key is refused by its own rule, any other unknown key is refused as a value. */
function checkValueKeys(values: Loose): Problem[] {
  return Object.keys(values).flatMap((k) => {
    if (LIGHT_KEYS.includes(k)) return [problem("light", `${k}: a care seed sets no light value`)];
    if (!isValueKey(k)) return [problem("value", `${k} is no care value`)];
    return checkValue(k, values[k]);
  });
}

/** Each value has one source and each source has a value (catalog-seed-format.md, rule 4 and "Sources"). */
function checkCareSources(values: Loose, sources: Loose, today: string): Problem[] {
  const problems: Problem[] = [];
  for (const k of Object.keys(sources)) {
    if (!Object.hasOwn(values, k))
      problems.push(problem("source", `${k}: a value that is not set has no source`));
  }
  for (const k of Object.keys(values)) {
    if (!Object.hasOwn(sources, k))
      problems.push(problem("source", `${k}: a set value needs its source`));
    else problems.push(...checkSource(k, sources[k], false, { today }));
  }
  return problems;
}

/** Checks one row of a care file. `row` is returned only when no rule fails. */
export function checkCareRow(
  raw: unknown,
  today: string,
): { row: CareRow | null; problems: Problem[] } {
  if (!isRecord(raw) || !sameKeys(raw, ROW_KEYS)) {
    return {
      row: null,
      problems: [problem("row", `a row has the keys ${ROW_KEYS.join(", ")} and no other`)],
    };
  }
  if (!isRecord(raw.values) || !isRecord(raw.sources)) {
    return { row: null, problems: [problem("row", "values and sources are objects")] };
  }
  const problems: Problem[] = [];
  if (!isCareLatin(raw.latin)) {
    problems.push(
      problem(
        "name",
        `latin "${String(raw.latin)}" is a species or a cultivar in normal form (Genus epithet)`,
      ),
    );
  }
  if (Object.keys(raw.values).length === 0) {
    problems.push(problem("row", "a row sets at least one value"));
  }
  problems.push(...checkValueKeys(raw.values), ...checkCareSources(raw.values, raw.sources, today));
  return { row: problems.length === 0 ? (raw as unknown as CareRow) : null, problems };
}
