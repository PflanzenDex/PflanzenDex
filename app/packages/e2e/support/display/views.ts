import { SCREENS } from "./one-screen/register";

/**
 * The views every account can open, derived from the register of the one-screen gate (issue 1137): destinations that need
 * no click and no query and are routes of their own (the role-bound review and operator views and the lock pages are not).
 * Each path once: the register holds more states of a path (the news banner on Heute, the failed load of Freunde), which
 * need the storage or the failing request that the gate sets up, and a path opened by itself shows neither.
 */
export const VIEWS: readonly string[] = [
  ...new Set(
    SCREENS.filter(
      (s) =>
        s.account === "test2" &&
        !s.steps &&
        !s.path.includes("?") &&
        !s.route &&
        !s.path.startsWith("/review"),
    ).map((s) => s.path),
  ),
];
