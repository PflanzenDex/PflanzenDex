/* eslint-disable security/detect-non-literal-fs-filename -- every path is a fixed folder or file of this package or comes from the checked-in register */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { FullConfig, FullResult, Reporter, Suite } from "@playwright/test/reporter";
import { SIZES, type Baseline, type Result } from "./one-screen/judge";
import { buildBaseline, entryOf, judgeBaseline } from "./one-screen/baseline";
import { SCREENS, selectedScreens } from "./one-screen/register";
import { measurementsOf } from "./one-screen/register.check";
import { activeSizeSet, sizesIn } from "./selection/size-set";
import {
  SHIFT_SIZES,
  buildShiftBaseline,
  judgeShiftBaseline,
  shiftMarkdown,
  type ShiftBaseline,
  type ShiftResult,
} from "./one-screen/judge.shift";
import { navigationVerdict } from "./navigation/report";

// Playwright reporter of the one-screen gate (issue 1137, QG-U8): after the run it merges the results of all workers,
// writes the table for the job summary, checks the baseline itself and, with ONE_SCREEN_WRITE=1, rewrites the baseline.

const cell = (r: Result | undefined, baseline: Baseline): string => {
  if (!r) return "-";
  const mark = r.failures.length === 0 ? "" : entryOf(baseline, r) ? " (listed)" : " **NEW**";
  if (r.size.startsWith("2560")) return (r.cap > 0 ? `cap +${r.cap} px` : "ok") + mark;
  const f = (n: number) => n.toFixed(2);
  return `${f(r.page)}/${f(r.inner)} \u2194 ${f(r.pageX)}/${f(r.innerX)}${mark}`;
};

/** The table for the job summary: page/inner per screen and size, failures marked. The merge of the shards uses it too (US-QG-01). */
export function reportMarkdown(results: readonly Result[], baseline: Baseline): string {
  // The columns are the sizes this run measures (ONE_SCREEN_SIZES, US-QG-02 issue 2666): all of them unless the set says otherwise.
  const names = sizesIn(activeSizeSet()).map((s) => s.name);
  const lines = [
    "## One screen (US-QS-15, QG-U8)",
    "",
    "Cells show page/inner (height of the content divided by the height of the window or region) and, after the arrow, page/inner sideways (width likewise); all must be at most 1.00 (1 px tolerance); below 768 px the heights of a view with a list and of Heute are shown only, and the first screen of every view is judged (title, first rows and primary action whole and not under a fixed bar; at 200 % text only the title).",
    "",
    "| size | measured | failing | listed in the baseline |",
    "| --- | --- | --- | --- |",
  ];
  for (const n of names) {
    const rows = results.filter((r) => r.size === n);
    const failing = rows.filter((r) => r.failures.length > 0);
    const listed = failing.filter((r) => entryOf(baseline, r)).length;
    lines.push(`| ${n} | ${rows.length} | ${failing.length} | ${listed} |`);
  }
  lines.push(
    "",
    `| screen | ${names.join(" | ")} |`,
    `| --- | ${names.map(() => "---").join(" | ")} |`,
  );
  const screens = [...new Set(results.map((r) => r.screen))].sort();
  for (const id of screens) {
    const row = names.map((n) =>
      cell(
        results.find((r) => r.screen === id && r.size === n),
        baseline,
      ),
    );
    lines.push(`| ${id} | ${row.join(" | ")} |`);
  }
  return lines.join("\n") + "\n";
}

export const REPORT_DIR = new URL("../../one-screen-report/", import.meta.url);
export const BASELINE_FILE = new URL(
  "../../../../config/gates/baselines/one-screen-baseline.json",
  import.meta.url,
);

export function readBaseline(): Baseline {
  return JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Baseline;
}

export function writeBaseline(baseline: Baseline): void {
  writeFileSync(BASELINE_FILE, JSON.stringify(baseline, null, 2) + "\n");
}

export function saveResults(id: string, results: readonly Result[]): void {
  const dir = new URL("results/", REPORT_DIR);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${id}.json`, dir), JSON.stringify(results));
}

// Layout shift (US-QS-14, DS-52, issue 1697): its own folder of the report, so the one-screen counts stay as they are.
const SHIFT_RESULTS = new URL("shift/results/", REPORT_DIR);
export const SHIFT_BASELINE_FILE = new URL(
  "../../../../config/gates/baselines/layout-shift-baseline.json",
  import.meta.url,
);

/** A missing baseline is an empty one: every load above the limit then fails by name (fail closed, P-10). */
export function readShiftBaseline(): ShiftBaseline {
  if (!existsSync(SHIFT_BASELINE_FILE)) return { maxEntries: 0, entries: [] };
  return JSON.parse(readFileSync(SHIFT_BASELINE_FILE, "utf8")) as ShiftBaseline;
}

export function writeShiftBaseline(baseline: ShiftBaseline): void {
  writeFileSync(SHIFT_BASELINE_FILE, JSON.stringify(baseline, null, 2) + "\n");
}

export function saveShiftResults(id: string, results: readonly ShiftResult[]): void {
  mkdirSync(SHIFT_RESULTS, { recursive: true });
  writeFileSync(new URL(`${id}.json`, SHIFT_RESULTS), JSON.stringify(results));
}

function readShiftResults(): ShiftResult[] {
  if (!existsSync(SHIFT_RESULTS)) return [];
  return readdirSync(SHIFT_RESULTS)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => JSON.parse(readFileSync(new URL(f, SHIFT_RESULTS), "utf8")) as ShiftResult[]);
}

/** The layout-shift part of the run: a complete run writes the baseline with ONE_SCREEN_WRITE=1 (a partial one fails it);
 * otherwise the baseline's own shape is judged here (the loads are judged per test). */
function shiftVerdict(status: FullResult["status"]): { status: FullResult["status"] } | undefined {
  const results = readShiftResults();
  if (results.length === 0) return undefined;
  const complete = results.length === selectedScreens().length * SHIFT_SIZES.length;
  if (process.env["ONE_SCREEN_WRITE"] === "1") {
    if (!complete) {
      console.error(
        `layout shift: ${results.length} cold loads, not a full run: baseline not written`,
      );
      return { status: "failed" };
    }
    const baseline = buildShiftBaseline(results);
    writeShiftBaseline(baseline);
    console.log(`layout shift: baseline written (${baseline.entries.length} entries)`);
  }
  const problems = judgeShiftBaseline(
    readShiftBaseline(),
    new Set(SCREENS.map((s) => s.id)),
    new Set(SHIFT_SIZES.map((s) => s.name)),
  );
  for (const p of problems) console.error(`layout shift: ${p} (${SHIFT_BASELINE_FILE.pathname})`);
  writeFileSync(
    new URL("shift/report.md", REPORT_DIR),
    shiftMarkdown(results, readShiftBaseline()),
  );
  return problems.length > 0 && status === "passed" ? { status: "failed" } : undefined;
}

const PROJECT = "one-screen";

function readResults(): Result[] {
  const dir = new URL("results/", REPORT_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as Result[]);
}

export default class OneScreenReporter implements Reporter {
  private active = false;

  onBegin(_config: FullConfig, suite: Suite): void {
    this.active = suite.suites.some((s) => s.project()?.name === PROJECT);
    if (!this.active) return;
    for (const dir of ["results/", "shift/", "navigation/"])
      rmSync(new URL(dir, REPORT_DIR), { recursive: true, force: true });
  }

  async onEnd(result: FullResult): Promise<{ status: FullResult["status"] } | undefined> {
    if (!this.active) return undefined;
    mkdirSync(REPORT_DIR, { recursive: true });
    const shift = shiftVerdict(result.status);
    const navigation = navigationVerdict(shift?.status ?? result.status); // US-QS-32: its own results and baseline
    const results = readResults();
    if (results.length === 0) return shift ?? navigation; // only the self-test, layout-shift or navigation tests ran
    // A full run measures every selected screen at every size of the run (UI_SCREENS, ONE_SCREEN_SIZES; US-QG-02 issue 2666).
    const complete = results.length === measurementsOf(selectedScreens());
    if (process.env["ONE_SCREEN_WRITE"] === "1") {
      if (!complete) {
        console.error(
          `one-screen: ${results.length} measurements, not a full run: baseline not written`,
        );
        return { status: "failed" };
      }
      writeBaseline(buildBaseline(results));
      console.log(
        `one-screen: baseline written (${buildBaseline(results).entries.length} entries)`,
      );
    }
    const baseline = readBaseline();
    const shiftReport = new URL("shift/report.md", REPORT_DIR);
    const shiftPart = existsSync(shiftReport) ? readFileSync(shiftReport, "utf8") : "";
    writeFileSync(new URL("report.md", REPORT_DIR), reportMarkdown(results, baseline) + shiftPart);
    writeFileSync(new URL("results.json", REPORT_DIR), JSON.stringify(results));
    const problems = judgeBaseline(
      baseline,
      new Set(SCREENS.map((s) => s.id)),
      new Set(SIZES.map((s) => s.name)),
    );
    for (const p of problems) console.error(`one-screen: ${p} (${BASELINE_FILE.pathname})`);
    if (problems.length > 0 && result.status === "passed") return { status: "failed" };
    return shift ?? navigation;
  }
}
