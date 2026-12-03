// The baseline of the navigation check (FR-QG-17, it only shrinks; US-QS-32, issue 2748): how the findings of a screen are compared
// with it, and what makes the file itself wrong. Pure, no browser. A display tolerance: loosening it turns a red run green (US-QG-07).
// The file is app/config/gates/baselines/navigation-baseline.json; an entry is a screen and the rule that it breaks today.
import { RULES, type Finding, type Rule } from "./judge.types";

export interface NavigationEntry {
  screen: string;
  rule: Rule;
  /** The issue that removes it (FX-41 step), and why it is listed: metadata, never compared. */
  issue?: number;
  reason?: string;
}

export interface NavigationBaseline {
  maxEntries: number;
  entries: NavigationEntry[];
}

const FILE = "app/config/gates/baselines/navigation-baseline.json";

/** The rules that a list of findings breaks, each once. */
const rulesOf = (found: readonly Finding[]): Rule[] => [...new Set(found.map((f) => f.rule))];

/**
 * The violations of one screen against the baseline: a rule that breaks and is not listed for the screen is new and fails with its
 * messages; a listed rule that no longer breaks is stale and fails until its entry is removed, so the baseline shrinks with each
 * fix (FR-QG-17). A screen that is `unstable` never reports a stale entry.
 */
export function judgeFindings(
  screen: string,
  found: readonly Finding[],
  baseline: NavigationBaseline,
  unstable = false,
): string[] {
  const listed = new Set(baseline.entries.filter((e) => e.screen === screen).map((e) => e.rule));
  const broken = new Set(rulesOf(found));
  const fresh = found
    .filter((f) => !listed.has(f.rule))
    .map((f) => `${screen}: ${f.rule}: ${f.message}`);
  const stale = unstable
    ? []
    : [...listed]
        .filter((rule) => !broken.has(rule))
        .map(
          (rule) =>
            `${screen}: ${rule} passes now, remove its entry from ${FILE} and lower maxEntries`,
        );
  return [...fresh, ...stale];
}

/** The baseline itself: only as long as `maxEntries` (it only shrinks), no entry twice, and only screens and rules that exist. */
export function judgeBaseline(
  baseline: NavigationBaseline,
  screens: ReadonlySet<string>,
): string[] {
  const problems: string[] = [];
  if (baseline.entries.length > baseline.maxEntries)
    problems.push(
      `navigation baseline has ${baseline.entries.length} entries, maxEntries is ${baseline.maxEntries}: it only shrinks (FR-QG-17)`,
    );
  if (baseline.entries.length < baseline.maxEntries)
    problems.push(
      `navigation baseline has ${baseline.entries.length} entries, maxEntries is ${baseline.maxEntries}: lower maxEntries to ${baseline.entries.length}`,
    );
  const seen = new Set<string>();
  for (const e of baseline.entries) {
    if (!screens.has(e.screen))
      problems.push(`navigation baseline names the unknown screen ${e.screen}`);
    if (!RULES.includes(e.rule))
      problems.push(`navigation baseline names the unknown rule ${String(e.rule)}`);
    if (seen.has(`${e.screen}|${e.rule}`))
      problems.push(`navigation baseline lists ${e.screen} twice for ${e.rule}`);
    seen.add(`${e.screen}|${e.rule}`);
    if (e.issue !== undefined && !(Number.isInteger(e.issue) && e.issue > 0))
      problems.push(
        `navigation baseline entry ${e.screen} ${e.rule} names no valid issue (${String(e.issue)})`,
      );
  }
  return problems;
}

/** The baseline that a full run would write: every screen and rule that breaks, in the order of the screens. */
export function buildBaseline(
  results: readonly { screen: string; findings: readonly Finding[] }[],
  previous: readonly NavigationEntry[] = [],
): NavigationBaseline {
  // The metadata (issue, reason) of an entry that stays is kept: a rewrite never drops it.
  const kept = new Map(previous.map((e) => [`${e.screen}|${e.rule}`, e]));
  const entries = results.flatMap((r) =>
    rulesOf(r.findings).map((rule): NavigationEntry => {
      const old = kept.get(`${r.screen}|${rule}`);
      return {
        screen: r.screen,
        rule,
        ...(old?.issue !== undefined ? { issue: old.issue } : {}),
        ...(old?.reason !== undefined ? { reason: old.reason } : {}),
      };
    }),
  );
  return { maxEntries: entries.length, entries };
}
