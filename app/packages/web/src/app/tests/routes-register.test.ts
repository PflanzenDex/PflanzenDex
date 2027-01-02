// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACCOUNT_SECTIONS } from "@/app/destinations/account-area/account-model/account-model";
import {
  ACCOUNT_TOPICS,
  accountTopicAddress,
} from "@/shared/patterns/navigation/navigation/account-address";
import {
  BATCH_PATH,
  COLLECTION_DEVICES_PATH,
  EXCHANGE_PATH,
  FRIENDS_PAGES,
  IMPORT_PATH,
  LABELS_PATH,
  MATCH_PATH,
  MILESTONES_PATH,
  PROGRESS_PATH,
  ZONES_PATH,
  ARCHIVE_PATH,
  CARDS_PATH,
  PATHS,
  READ_PAGE_PATHS,
  TODAY_SECTION,
  TODAY_SECTIONS,
  friendsPageAddress,
  todayAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import {
  EXCHANGE_ENTRIES,
  MATCH_ANSWERS_PATH,
  MATCH_CARD_PATTERN,
  MATCH_HELP_PATH,
  exchangeEntryPattern,
} from "@/shared/patterns/navigation/navigation/friends-address";
import { PAGE_TABS, pushedPagePattern } from "@/shared/patterns/navigation/pushed-page/pushed-page";

// US-QS-15 (issue 1137): the one-screen gate (QG-U8) measures every route; a route missing from its register fails here.
describe("US-QS-15 every route is in the register of the one-screen gate", () => {
  // The `src` folder, found from this file (app/tests).
  const SRC = fileURLToPath(new URL("../../", import.meta.url));
  const read = (file: string) => readFileSync(`${SRC}${file}`, "utf8");
  const REGISTER = JSON.parse(
    readFileSync(`${SRC}../../e2e/support/display/screens.json`, "utf8"),
  ) as { id: string; path: string; route?: string }[];
  const norm = (route: string) => route.replace(/:[A-Za-z]+/g, ":id").replace(/\/$/, "") || "/";

  // The route patterns of the app, built from the constants the route files use.
  const ROUTES = [
    "/",
    "/unlock/:id",
    "/label/:id",
    ...Object.values(PATHS),
    LABELS_PATH,
    MILESTONES_PATH,
    PROGRESS_PATH,
    ZONES_PATH,
    CARDS_PATH,
    ARCHIVE_PATH,
    IMPORT_PATH,
    BATCH_PATH,
    COLLECTION_DEVICES_PATH,
    ...Object.values(READ_PAGE_PATHS),
    EXCHANGE_PATH,
    MATCH_PATH,
    MATCH_CARD_PATTERN,
    MATCH_HELP_PATH,
    MATCH_ANSWERS_PATH,
    ...EXCHANGE_ENTRIES.map(exchangeEntryPattern),
    ...FRIENDS_PAGES.map(friendsPageAddress),
    `${PATHS.friends}/:friendId`,
    `${PATHS.friends}/:friendId/devices`,
    `${PATHS.review}/:caseId`,
    `${PATHS.review}/merge-entries`,
    `${PATHS.operator}/:section`,
    ...PAGE_TABS.flatMap((tab) => [
      pushedPagePattern(tab, "species"),
      pushedPagePattern(tab, "card"),
    ]),
    pushedPagePattern("collection", "plant"),
    pushedPagePattern("collection", "wish"),
    pushedPagePattern("collection", "device"),
    ...Object.values(ACCOUNT_SECTIONS).map((section) => `${PATHS.account}/${section}`),
    // The topic pages of "Konto" and the page of one function (US-QS-17). "Push-Geräte" is left out: while push is not set
    // up its address leads back to "Erinnerungen" (US-MON-08), so no screen can show it; account-area.test.tsx tests that.
    ...Object.entries(ACCOUNT_TOPICS).flatMap(([section, topics]) =>
      topics
        .filter((topic) => topic !== "devices")
        .map((topic) => accountTopicAddress(section as keyof typeof ACCOUNT_TOPICS, topic)),
    ),
    `${PATHS.account}/functions/:id`,
    ...TODAY_SECTIONS.map(todayAddress),
    // The page of one open treatment under "Behandlungen" (US-BEH-01).
    `${todayAddress(TODAY_SECTION.treatments)}/:treatmentId`,
  ].map(norm);

  // Every `path=` expression of the route files. A new route adds one: add it to ROUTES above and give the register
  // (app/packages/e2e/support/display/screens.json) an entry for it.
  const FILES = [
    "app/routes.tsx",
    "app/destinations/area-parts/simple-routes/simple-routes.tsx",
    "app/destinations/area-parts/simple-routes/exchange-routes/exchange-routes.tsx",
    "app/destinations/area-parts/simple-routes/topic-routes/topic-routes.tsx",
    "app/destinations/collection-area/hand-over-routes/hand-over-routes.tsx",
    "app/destinations/collection-area/collection-sub-routes/collection-sub-routes.tsx",
  ];
  const KNOWN_EXPRESSIONS = [
    '"*"',
    '"/"',
    '"/unlock/:id"',
    '"/label/:id"',
    '":friendId"',
    '":friendId/devices"',
    '":caseId"',
    '"merge-entries"',
    '":section"',
    "LABELS_PATH",
    "MILESTONES_PATH",
    "PROGRESS_PATH",
    "ZONES_PATH",
    "CARDS_PATH",
    "ARCHIVE_PATH",
    "IMPORT_PATH",
    "BATCH_PATH",
    "COLLECTION_DEVICES_PATH",
    "readPage",
    "EXCHANGE_PATH",
    "MATCH_PATH",
    "MATCH_CARD_PATTERN",
    "MATCH_HELP_PATH",
    "MATCH_ANSWERS_PATH",
    "PATHS.discover",
    "PATHS.friends",
    "PATHS.review",
    "PATHS.operator",
    "PATHS.collection",
    "PATHS.today",
    "`${PATHS.account}/*`",
    "pushedPagePattern(tab, kind)",
    'pushedPagePattern("collection", "plant")',
    'pushedPagePattern("collection", "wish")',
    'pushedPagePattern("collection", "device")',
    "todayAddress(section)",
    "`${todayAddress(TODAY_SECTION.treatments)}/:treatmentId`",
    "friendsPageAddress(name)",
    "exchangeEntryPattern(entry)",
  ];

  /** The expression after each `path=`: a quoted string, or the text between the braces (template strings may hold braces). */
  const expressionsIn = (source: string): string[] =>
    source
      .split("path=")
      .slice(1)
      .map((rest) => {
        if (rest.startsWith('"')) return rest.slice(0, rest.indexOf('"', 1) + 1);
        let depth = 0;
        for (let i = 0; i < rest.length; i++) {
          depth += rest[i] === "{" ? 1 : rest[i] === "}" ? -1 : 0;
          if (depth === 0) return rest.slice(1, i);
        }
        return rest;
      });

  /** The route a register entry stands for: its `route`, or the path without the query. */
  const routeOf = (entry: { path: string; route?: string }): string =>
    norm(entry.route ?? entry.path.split("?")[0] ?? "");

  it("US-QS-15 the route files declare no route that this test does not know", () => {
    const found = FILES.flatMap((file) => expressionsIn(read(file)));
    expect([...new Set(found)].sort()).toEqual([...KNOWN_EXPRESSIONS].sort());
  });

  it("US-QS-15 every route has at least one screen in the register", () => {
    const covered = new Set(REGISTER.map(routeOf));
    expect(ROUTES.filter((route) => !covered.has(route))).toEqual([]);
  });

  it("US-QS-15 every route named in the register is a route of the app", () => {
    const known = new Set(ROUTES);
    const unknown = REGISTER.filter((s) => !known.has(routeOf(s)));
    expect(unknown.map((s) => s.id)).toEqual([]);
  });
});
