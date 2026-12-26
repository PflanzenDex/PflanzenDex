// The files that can change a screen or a browser spec at all (US-QG-02, issues 2666 and 2895). The touched-screens mapper and
// the spec selection read it. A file that is in scope and that nothing here names selects every screen: a mistake costs time,
// never coverage.

/** The paths that can change a screen; anything else in the repository is no UI (docs, core, api, tools). */
const IN_SCOPE = [
  "app/packages/web/",
  "app/packages/e2e/",
  "app/packages/api/perf/demo-seed/",
  "app/packages/api/perf/catalog-seed/",
  "app/config/gates/",
  ".github/",
];

/**
 * The gate files that no UI gate and no browser test reads: they belong to checks of code quality, dependencies, stories and
 * reference docs. A new file in this folder selects every screen until it is named here.
 */
export const UNREAD_GATES: ReadonlySet<string> = new Set(
  [
    "audit-allowlist.json",
    "conformance-allowlist.json",
    "coverage-thresholds.json",
    "fallow.json",
    "baselines/constants-baseline.json",
    "baselines/hooks-baseline.json",
    "baselines/layout-baseline.json",
    "baselines/page-snapshots-baseline.json",
    "baselines/quality-baseline.json",
    "baselines/quality-ds-baseline.json",
    "baselines/quarantine-baseline.json",
    "baselines/reference-baseline.json",
    "baselines/scroll-markers-baseline.json",
    "baselines/sheet-register-baseline.json",
  ].map((name) => `app/config/gates/${name}`),
);

/** The files under .github/ that run the UI gates and the browser tests: the workflow and the setup it uses. */
const CI_OF_THE_GATES = [".github/workflows/ci.yml", ".github/actions/"];
const DEVICE_FLOWS = "app/packages/e2e/support/device-check/flows/";

/** A file in scope that no UI gate and no browser test reads: another workflow, a file of the repository host, a gate file of another check, a flow of the device check. */
export function isUnread(file: string): boolean {
  if (file.startsWith(".github/")) return !CI_OF_THE_GATES.some((path) => file.startsWith(path));
  return UNREAD_GATES.has(file) || file.startsWith(DEVICE_FLOWS);
}

/** Whether a file can change a screen at all. */
export function canChangeScreen(file: string): boolean {
  const inScope = file === "Makefile" || IN_SCOPE.some((prefix) => file.startsWith(prefix));
  return inScope && !isUnread(file);
}
