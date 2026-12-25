// Deferred acceptance criteria (owner decision 2026-12-25, docs/specs/product/14-cross-cutting.md, "The existing tests of a
// deferred criterion stay"). A criterion the product does not hold to yet keeps its checks in the repo. They run only when a
// run names their group in E2E_DEFERRED, for example `E2E_DEFERRED=text-200 make e2e`, or several: `E2E_DEFERRED=text-200,forced-colors`.
// No nightly job and no pull request job names a group, so none of these checks runs there. Reduced motion is not a group: its
// two short tests stay in the blocking run.

export const DEFERRED_GROUPS = [
  "text-200", // 1.4.4: 200 % text
  "orientation", // 1.3.4: the portrait and landscape layouts
  "text-spacing", // 1.4.12: the spacing a user may set
  "zoom-400", // 1.4.10: 400 % zoom, the check at 320 CSS px
  "forced-colors", // 1.4.11 part: forced colors (Windows contrast themes)
] as const;
export type DeferredGroup = (typeof DEFERRED_GROUPS)[number];

/** The group names of E2E_DEFERRED (comma separated). An unknown name throws: a typo must not switch nothing on silently (P-10). */
export function deferredNames(
  env: Record<string, string | undefined> = process.env,
): DeferredGroup[] {
  const names = (env["E2E_DEFERRED"] ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const known: readonly string[] = DEFERRED_GROUPS;
  const unknown = names.filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    throw new Error(
      `E2E_DEFERRED names no deferred group: ${unknown.join(", ")}; the groups are ${DEFERRED_GROUPS.join(", ")}`,
    );
  }
  return names as DeferredGroup[];
}

/** True when the run names the group, so its deferred checks run. */
export function deferredOn(
  group: DeferredGroup,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return deferredNames(env).includes(group);
}

/** The text sizes of a check: 100 % always; 200 % only when the group text-200 is named. */
export function textSizesOn(
  env: Record<string, string | undefined> = process.env,
): readonly (100 | 200)[] {
  return deferredOn("text-200", env) ? [100, 200] : [100];
}
