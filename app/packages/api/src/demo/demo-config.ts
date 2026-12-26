// The demo switch of the test host (US-ACC-07). `DEMO_MODE` is `on`, `off` or unset (off). The test host's compose overlay sets
// `on` together with `PFLANZENDEX_ENV: test`; the production compose file has no switch, so production stays off.

/** The environments in which the demo may run: the test host and a developer's machine (US-ACC-07). */
const DEMO_ENVIRONMENTS = new Set(["test", "local"]);

/**
 * Whether the demo account is offered on this server. Any value other than `on` or `off` stops the start (P-10). `on` also
 * stops the start unless `PFLANZENDEX_ENV` names the test host or a developer's machine: a copied overlay on another host
 * then cannot open the demo (security review #2972, finding 2).
 */
export function demoModeFromEnv(env: {
  DEMO_MODE?: string | undefined;
  PFLANZENDEX_ENV?: string | undefined;
}): boolean {
  const value = (env.DEMO_MODE ?? "").trim();
  if (value === "" || value === "off") return false;
  if (value !== "on") throw new Error(`DEMO_MODE must be "on" or "off", got "${value}"`);
  const environment = (env.PFLANZENDEX_ENV ?? "").trim();
  if (!DEMO_ENVIRONMENTS.has(environment))
    throw new Error(
      `DEMO_MODE=on needs PFLANZENDEX_ENV "test" or "local", got "${environment}": the demo is refused elsewhere`,
    );
  return true;
}
