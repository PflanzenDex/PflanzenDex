// The specs that `make e2e` runs (US-QG-02, issue 2289). playwright.config.ts reads GATE_SPECS to exclude the specs of the
// read-only gates and of the device check, which have their own projects; the spec selection and the register test read the
// same pattern, so the three cannot disagree about which spec is a browser spec of make e2e.

/** The specs of the read-only gates and of the device check (anchored on the file name). */
export const GATE_SPECS =
  /(one-screen|merge-shards|touched-screens|selection|offline-shell|a11y-routes(-self-test)?|display-checks\.device(\.self|\.self-checks|\.self-summary|\.self-phone|\.self-engine|\.self-groups)?)\.spec\.ts$/;

/** A spec that `make e2e` runs: a `.spec.ts` of the tests folder that no gate owns. `file` is relative to the e2e package. */
export function isRunSpec(file: string): boolean {
  return /^tests\/.+\.spec\.ts$/.test(file) && !GATE_SPECS.test(file);
}
