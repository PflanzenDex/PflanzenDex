// Public interface of the `demo` module (US-ACC-07). The seed of the demo data is not exported here: main.ts imports it
// (`demo-data.ts`), so the app itself never depends on the seed code of `perf/`.
export { demoModeFromEnv } from "./demo-config";
export { DEMO_ACCOUNTS, DEMO_SUBJECTS, isDemoSubject } from "./demo-subjects";
export {
  acceptDemoTokens,
  createDemoTokens,
  reviewerWithDemo,
  type DemoSession,
  type DemoTokens,
} from "./demo-tokens";
export { demoReset, type DemoReset } from "./demo-reset";
export { demoRoutes, type DemoOptions } from "./demo-routes";
export { guardDemoAccount } from "./demo-guard";
