/* eslint-disable security/detect-non-literal-fs-filename -- every path is the fixed report folder or the fixed baseline file of this package */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { FullResult } from "@playwright/test/reporter";
import { SCREENS, selectedScreens } from "../one-screen/register";
import { buildBaseline, judgeBaseline } from "./baseline";
import { BASELINE_FILE, readNavigationBaseline } from "./files";
import type { Finding } from "./judge.types";
import { UNKNOWN_ADDRESSES } from "./unknown";

// The report of the navigation check (US-QS-32, issue 2748), as the layout-shift check has it (reporter.ts): each test saves the
// findings of its screen or address; after the run the reporter judges the baseline itself and, with ONE_SCREEN_WRITE=1 on a
// complete run, writes it (`pnpm run one-screen:write`; a partial run never writes). A baseline only shrinks: a write that grows it
// is stopped by the baseline-growth rule of the hook and of `make merge` (FR-QG-17).

const RESULTS = new URL("../../../one-screen-report/navigation/results/", import.meta.url);

export interface NavigationResult {
  screen: string;
  findings: Finding[];
}

export function saveNavigationResults(result: NavigationResult): void {
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(
    new URL(`${result.screen.replace(":", "_")}.json`, RESULTS),
    JSON.stringify(result),
  );
}

function readResults(): NavigationResult[] {
  if (!existsSync(RESULTS)) return [];
  return readdirSync(RESULTS)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(new URL(f, RESULTS), "utf8")) as NavigationResult);
}

/** The screens and addresses that a complete run judges: the selected screens and the addresses that belong to them. */
function judgedNames(): string[] {
  const here = selectedScreens().map((s) => s.id);
  const probes = UNKNOWN_ADDRESSES.filter((p) => here.includes(p.home)).map((p) => p.id);
  return [...here, ...probes];
}

/** The navigation part of the verdict: nothing when no navigation test ran; otherwise the shape of the baseline, and its rewrite. */
export function navigationVerdict(
  status: FullResult["status"],
): { status: FullResult["status"] } | undefined {
  const results = readResults();
  if (results.length === 0) return undefined;
  if (process.env["ONE_SCREEN_WRITE"] === "1") {
    if (results.length !== judgedNames().length) {
      console.error(`navigation: ${results.length} results, not a full run: baseline not written`);
      return { status: "failed" };
    }
    const order = new Map(judgedNames().map((name, i) => [name, i]));
    const sorted = [...results].sort(
      (a, b) => (order.get(a.screen) ?? 0) - (order.get(b.screen) ?? 0),
    );
    const baseline = buildBaseline(sorted, readNavigationBaseline().entries);
    writeFileSync(BASELINE_FILE, JSON.stringify(baseline, null, 2) + "\n");
    console.log(`navigation: baseline written (${baseline.entries.length} entries)`);
  }
  const known = new Set([...SCREENS.map((s) => s.id), ...UNKNOWN_ADDRESSES.map((u) => u.id)]);
  const problems = judgeBaseline(readNavigationBaseline(), known);
  for (const p of problems) console.error(`navigation: ${p} (${BASELINE_FILE.pathname})`);
  return problems.length > 0 && status === "passed" ? { status: "failed" } : undefined;
}
