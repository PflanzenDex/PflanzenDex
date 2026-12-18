// The demo switch of the test host (US-ACC-07). `DEMO_MODE` is `on`, `off` or unset (off). The test host's compose
// overlay sets `on`; the production compose file has no switch, so production stays off.

/** Whether the demo account is offered on this server. Any value other than `on` or `off` stops the start (P-10). */
export function demoModeFromEnv(env: {
  DEMO_MODE?: string | undefined;
  PFLANZENDEX_ENV?: string | undefined;
}): boolean {
  const value = (env.DEMO_MODE ?? "").trim();
  if (value === "" || value === "off") return false;
  if (value !== "on") throw new Error(`DEMO_MODE must be "on" or "off", got "${value}"`);
  const environment = (env.PFLANZENDEX_ENV ?? "").trim();
  if (environment === "prod" || environment === "production")
    throw new Error(`DEMO_MODE=on is refused when PFLANZENDEX_ENV is "${environment}"`);
  return true;
}
