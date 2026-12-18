// Public interface of the `demo` module (US-ACC-07). The seed of the demo data is not exported here: `src/demo-data.ts`
// wires it in main.ts, so the app itself never depends on the seed code of `perf/`.
export { demoModeFromEnv } from "./demo-config";
export { DEMO_ACCOUNTS, DEMO_SUBJECTS } from "./demo-subjects";
export { createDemoTokens, reviewerWithDemo, type DemoTokens } from "./demo-tokens";
export { demoReset, type DemoReset } from "./demo-reset";
export { demoRoutes, type DemoOptions } from "./demo-routes";
export { guardDemoAccount, refuseDemoWrites } from "./demo-guard";
