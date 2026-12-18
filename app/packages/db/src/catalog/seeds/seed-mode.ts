// The switch of the seed runner (issue 2967): `CATALOG_SEED=off` skips the seeds (unit test databases, a deploy that
// loads the catalog another way). Unset or `on` runs them; any other value is refused, so a typo never skips silently.

/** True when the seeds run; throws on a value that is neither `on` nor `off` (P-10, nothing skipped by accident). */
export function catalogSeedsEnabled(value: string | undefined): boolean {
  if (value === undefined || value === "" || value === "on") return true;
  if (value === "off") return false;
  throw new Error(`CATALOG_SEED must be "on" or "off", not "${value}"`);
}
