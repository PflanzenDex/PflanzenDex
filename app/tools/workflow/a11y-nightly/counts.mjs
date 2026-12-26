// The counts of the warning tier of the accessibility gate (US-QG-02, issue 2666): pure functions over the results of the three
// warning runs. No file and no gh call here; report.mjs reads the files and keeps the rolling issue. A missing or unreadable
// list of results is "unknown", never 0 (P-10).

/** A count is a number of findings, or the word unknown when the run left no results (never a silent 0). */
export const UNKNOWN = "unknown";
/** The rules that a findings count names in its line: the top ones, then `, ...` when there are more. */
const TOP_RULES = 3;

/** One-screen results with at least one failure: the number of screen and size pairs that do not fit in one run. */
export function countOneScreen(results) {
  return results.filter((result) => Array.isArray(result.failures) && result.failures.length > 0)
    .length;
}

/** The order of the rules: the most elements first, then the rule name (plain code order, the same on every runner). */
function byElementsThenRule(a, b) {
  if (a.elements !== b.elements) return b.elements - a.elements;
  if (a.rule === b.rule) return 0;
  return a.rule < b.rule ? -1 : 1;
}

/**
 * The findings of a run in the units of the report (US-QG-02): the elements over every finding, the distinct screens with a
 * finding, and per rule ("<kind> <rule>") its elements and the distinct screens that it flags.
 */
export function summarizeA11y(results) {
  const screens = new Set();
  const rules = new Map();
  let elements = 0;
  for (const result of results) {
    for (const found of result.findings ?? []) {
      const count = found.count ?? 0;
      const name = `${found.kind} ${found.rule}`;
      const rule = rules.get(name) ?? { rule: name, elements: 0, screens: new Set() };
      rule.elements += count;
      rule.screens.add(result.screen);
      rules.set(name, rule);
      elements += count;
      screens.add(result.screen);
    }
  }
  const list = [...rules.values()]
    .map((rule) => ({ rule: rule.rule, elements: rule.elements, screens: rule.screens.size }))
    .sort(byElementsThenRule);
  return { elements, screens: screens.size, rules: list };
}

/** The accessibility findings of a run: the elements counted over every screen, size, check and rule. */
export function countA11y(results) {
  return summarizeA11y(results).elements;
}

/** The list of results in a text, or undefined when the file is missing or holds no list. */
function resultsOf(text) {
  if (text === undefined) return undefined;
  const results = JSON.parse(text);
  return Array.isArray(results) ? results : undefined;
}

/** The count of one results file of a gate, or unknown when the file is missing or is not a list of results. */
export function countFile(kind, text) {
  const results = resultsOf(text);
  if (!results) return UNKNOWN;
  return String(kind === "one-screen" ? countOneScreen(results) : countA11y(results));
}

const plural = (n, one, many) => (n === 1 ? one : many);

/** The 200 % text count: its screen and size pairs with the unit, or 0. */
function pairsText(n) {
  if (n === 0) return "0";
  return `${n} screen and size ${plural(n, "pair", "pairs")}`;
}

/** The top rules of a findings count, each with its elements and its screens; `, ...` follows when there are more. */
function rulesText(rules) {
  const top = rules
    .slice(0, TOP_RULES)
    .map(
      (rule) =>
        `${rule.rule}: ${rule.elements} on ${rule.screens} ${plural(rule.screens, "screen", "screens")}`,
    );
  return top.join(", ") + (rules.length > TOP_RULES ? ", ..." : "");
}

/** The findings count: its elements, then the rules that make them up in brackets; zero is 0 alone. */
function findingsText(summary) {
  if (summary.elements === 0) return "0";
  const elements = `${summary.elements} ${plural(summary.elements, "element", "elements")}`;
  return `${elements} (${rulesText(summary.rules)})`;
}

/**
 * The text of one results file in the run line (US-QG-02): the screen and size pairs of the 200 % text run, or the findings of a
 * walk with the rules that make them up; unknown when the file is missing or is not a list of results.
 */
export function describeFile(kind, text) {
  const results = resultsOf(text);
  if (!results) return UNKNOWN;
  return kind === "one-screen"
    ? pairsText(countOneScreen(results))
    : findingsText(summarizeA11y(results));
}
