// The specs that `make e2e` runs (US-QG-02, issue 2289). playwright.config.ts reads GATE_SPECS to exclude the specs of the
// read-only gates and of the device check, which have their own projects; the spec selection and the register test read the
// same pattern, so the three cannot disagree about which spec is a browser spec of make e2e.

/** The specs of the read-only gates and of the device check (anchored on the file name). */
export const GATE_SPECS =
  /(one-screen(-self-test)?|merge-shards|touched-screens|selection|offline-shell|a11y-routes(-self-test)?|display-checks\.device(\.self|\.self-checks|\.self-summary|\.self-phone|\.self-engine|\.self-groups)?)\.spec\.ts$/;

/** A spec that `make e2e` runs: a `.spec.ts` of the tests folder that no gate owns. `file` is relative to the e2e package. */
export function isRunSpec(file: string): boolean {
  return /^tests\/.+\.spec\.ts$/.test(file) && !GATE_SPECS.test(file);
}

const SCREENS = { "one-screen": /one-screen\.spec\.ts$/, "a11y-routes": /a11y-routes\.spec\.ts$/ };
const SELF_TESTS = {
  "one-screen": /(one-screen-self-test|merge-shards|touched-screens|selection)\.spec\.ts$/,
  "a11y-routes": /a11y-routes-self-test\.spec\.ts$/,
};

/**
 * The specs of a UI gate in the shard `shard` ("i/n", "" for a run without shards). The screens are split over all shards; the
 * self-tests judge no screen, so only the last shard runs them (US-QG-02, issue 3307; shard 1 has the offline start).
 */
export function uiGateSpecs(gate: keyof typeof SCREENS, shard: string): RegExp[] {
  const [index, count] = shard.split("/");
  return index === count || shard === "" ? [SCREENS[gate], SELF_TESTS[gate]] : [SCREENS[gate]];
}
