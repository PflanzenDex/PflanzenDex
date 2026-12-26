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

const GROUP_SIZE = 6;

/**
 * The same views in groups of six, one test per group (issue 3298): a test signs in once for its group, and no test grows
 * with the register. `name` stands in the test title; the check names the view itself in its message.
 */
export const VIEW_GROUPS: readonly { name: string; views: readonly string[] }[] = Array.from(
  { length: Math.ceil(VIEWS.length / GROUP_SIZE) },
  (_, i) => {
    const views = VIEWS.slice(i * GROUP_SIZE, (i + 1) * GROUP_SIZE);
    return { name: `views ${i * GROUP_SIZE + 1} to ${i * GROUP_SIZE + views.length}`, views };
  },
);
