import { existsSync, readFileSync } from "node:fs";
import type { NavigationBaseline } from "./baseline";
import type { RegisterLayer } from "./judge.types";

// The configs that the navigation check reads (US-QS-32, issue 2748): the task sheets of the sheet register
// (`app/config/ui/sheet-layers.json`, checked by the static gate `sheet-register`, issue 2893) and the baseline of this check
// (`app/config/gates/baselines/navigation-baseline.json`). The register gives each sheet its class and the control that ends it, so
// its German labels meet the rendered sheet. A checkout without the register (the static gate is not merged yet) has no task
// sheets here: the check then judges no end of a sheet and says nothing about it.

const GATES = new URL("../../../../../config/gates/", import.meta.url);
const REGISTER = new URL("../../../../../config/ui/sheet-layers.json", import.meta.url);
export const BASELINE_FILE = new URL("baselines/navigation-baseline.json", GATES);

/** The `layers` of the sheet register; none while the file is not there. */
export function readSheetLayers(): readonly RegisterLayer[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed config file, not from input
  if (!existsSync(REGISTER)) return [];
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed config file, not from input
  const register = JSON.parse(readFileSync(REGISTER, "utf8")) as { layers?: RegisterLayer[] };
  return register.layers ?? [];
}

/** The baseline of the navigation check; a missing file is an empty baseline, so every finding then fails by name (P-10). */
export function readNavigationBaseline(): NavigationBaseline {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file of the gate configs, not from input
  if (!existsSync(BASELINE_FILE)) return { maxEntries: 0, entries: [] };
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file of the gate configs, not from input
  return JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as NavigationBaseline;
}
