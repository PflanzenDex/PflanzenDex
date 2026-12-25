import type { Locator, Page } from "@playwright/test";
import { openView, signInToApp } from "../../../support/display/display";
import { expect, test } from "../../../support/fixtures";
import { deferredOn } from "../../../support/deferred";

// US-QS-32 (issue 2293): the page "Neu bei Freunden" on "Heute" (/today/news) at 200 % text and on a phone at 200 % zoom
// (SG-TOUCH-01, SG-LIST-03, QG-U8). Its plant rows keep the height of their content, they never overlap, and every friend is
// a section of the one scrolling list (SG-LIST-06, issue 2419). The news come from a fixture of the route `/feed/banner`: the layout depends on the plants
// and their names only, so it is the same on every run. Every other read and every write goes to the real API.

const API = `http://localhost:${process.env["E2E_API_PORT"] ?? "3000"}`;
const WEB = `http://localhost:${process.env["E2E_WEB_PORT"] ?? "5173"}`;
const LAYER = "/today/news";
/** The accessible name of the list of plants of one friend in the layer (`feed.list`). */
const LIST = "Neuigkeiten";
/** The rows of the fixture: six of Clara, two of Lars. */
const ROWS = 8;

const CLARA = { friendId: "f1", friendName: "Clara" };
const LARS = { friendId: "f2", friendName: "Lars" };

/** One line of the banner (`BannerItem`): the plants of one species of one friend, with the names as the API gives them. */
const plant = (
  friend: { friendId: string; friendName: string },
  speciesLatin: string | null,
  speciesGerman: string | null,
  count: number,
) => ({ ...friend, speciesLatin, speciesGerman, count });

/**
 * Two friends with new plants (issue 2293): Clara's six rows (seven plants) have long names, so they wrap at 200 % text and
 * the layer scrolls. Lars has two rows. Every friend is a section.
 */
const BANNER = {
  firstVisit: false,
  count: 9,
  asOf: "2026-11-19T10:00:00.000Z",
  items: [
    plant(CLARA, null, "Glücksfeder", 2),
    plant(CLARA, "Epipremnum aureum", "Gemeine Efeutute mit gelb marmorierten Blättern", 1),
    plant(CLARA, "Monstera deliciosa", null, 1),
    plant(CLARA, null, "Zimmerlinde", 1),
    plant(CLARA, null, "Bogenhanf", 1),
    plant(CLARA, "Sansevieria trifasciata 'Laurentii'", null, 1),
    plant(LARS, null, "Schwertfarn", 1),
    plant(LARS, null, null, 1),
  ],
  read: [],
};

/** 200 % text, set before the page loads (`addInitScript`), as the browser's own text size is: the first layout already uses it. */
async function textAt200(page: Page): Promise<void> {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.head) return;
      const style = document.createElement("style");
      style.textContent = "html { font-size: 200% !important; }";
      document.head.append(style);
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
}

/** The banner of the API, answered by the fixture; the rest of the API is the real one. */
async function fixtureBanner(page: Page): Promise<void> {
  await page.route(
    (url) => url.href === `${API}/feed/banner`,
    (route) => {
      if (route.request().method() !== "GET") return route.continue();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": WEB },
        body: JSON.stringify(BANNER),
      });
    },
  );
}

/**
 * A fresh account has "Freunde" locked until it has five plants (US-ONB-05), and while it is locked the news page shows the
 * lock line only (US-QS-32, F-0103). Unlock it as the keeper does, with "Jetzt freischalten" on the lock page.
 */
async function unlockFriends(page: Page): Promise<void> {
  await openView(page, "/unlock/friends");
  await page.getByRole("button", { name: "Jetzt freischalten" }).click();
  // The lock page itself is `/unlock/friends`: only the path `/friends` says that the unlock is saved (issue 2289).
  await expect(page).toHaveURL((url) => url.pathname === "/friends");
}

type Box = { top: number; bottom: number; height: number };

async function boxOf(locator: Locator): Promise<Box> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error("the element has no box");
  return { top: box.y, bottom: box.y + box.height, height: box.height };
}

/**
 * The rows of the layer at the current window and text size: every row is at least as high as its link and its content (a row
 * that shrinks cuts its text, issue 2293), no row overlaps the row before it, every section heading stands above its first
 * row, and nothing runs sideways. The layer is one scrolling list of sections (SG-LIST-06): every friend is on it, with no pages.
 * Returns the number of rows.
 */
async function expectRowsApart(page: Page, size: string): Promise<number> {
  // The rows are the entries; the end marker "Das waren alle n" is the last item of the last list but no row.
  const rows = page.getByRole("grid", { name: LIST }).locator("li:not([data-list-end])");
  const count = await rows.count();
  expect(count, `${size}: the layer shows every row, ${ROWS} of them`).toBe(ROWS);
  let previousBottom = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    const box = await boxOf(row);
    const link = await boxOf(row.getByRole("link"));
    const content = await row.evaluate((el) => el.scrollHeight);
    expect(
      box.height,
      `${size}: row ${i + 1} is ${box.height} px high, its link is ${link.height} px and its content ${content} px`,
    ).toBeGreaterThanOrEqual(Math.max(link.height, content) - 1);
    expect(
      box.top,
      `${size}: row ${i + 1} starts at ${box.top} px, above the row before it, which ends at ${previousBottom} px`,
    ).toBeGreaterThanOrEqual(previousBottom - 0.5);
    previousBottom = box.bottom;
  }
  // The sections of the friends: the list of the page is a named region around them, and it holds regions itself.
  const sections = page
    .getByRole("region")
    .filter({ has: page.getByRole("grid", { name: LIST }) })
    .filter({ hasNot: page.getByRole("region") });
  await expect(sections, `${size}: every friend is a section`).toHaveCount(2);
  for (let i = 0; i < (await sections.count()); i++) {
    const section = sections.nth(i);
    const heading = await boxOf(section.getByRole("heading", { level: 2 }));
    const first = await boxOf(section.locator("li:not([data-list-end])").first());
    expect(
      first.top,
      `${size}: the first row of section ${i + 1} starts above the bottom of its heading`,
    ).toBeGreaterThanOrEqual(heading.bottom - 0.5);
  }
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(sideways, `${size}: the page scrolls sideways`).toBeLessThanOrEqual(0);
  return count;
}

/** The phone sizes of the layer (issue 2293): the 206 px layout width of a phone at 200 % zoom, and two sizes at 200 % text. */
const PHONE_SIZES = [
  { width: 206, height: 380, text200: false, label: "206x380 at 100 % (a phone at 200 % zoom)" },
  { width: 180, height: 400, text200: true, label: "180x400 at 200 % text" },
  { width: 360, height: 640, text200: true, label: "360x640 at 200 % text" },
] as const;

test.describe("US-QS-15 · US-QS-32 the layer Neu bei Freunden on Heute: every friend is a section, rows keep their height (issue 2293)", () => {
  for (const size of PHONE_SIZES) {
    test(`US-QS-32 the layer on a phone at ${size.label}: every friend is a section and every row keeps its height (issue 2293)`, async ({
      page,
      account,
    }, info) => {
      test.skip(
        info.project.name !== "mobil",
        "a phone width: from 768 px the layer is a dialog, the desktop project checks that",
      );
      test.skip(
        size.text200 && !deferredOn("text-200"),
        "200 % text is deferred: run it with E2E_DEFERRED=text-200",
      );
      await fixtureBanner(page);
      await page.setViewportSize({ width: size.width, height: size.height });
      await signInToApp(page, account);
      await unlockFriends(page);
      if (size.text200) await textAt200(page);
      await openView(page, LAYER);
      await expectRowsApart(page, size.label);
    });
  }

  test("US-QS-32 the layer as a centred dialog from 768 px at 200 % text: every friend is a section and every row keeps its height (issue 2293)", async ({
    page,
    account,
  }, info) => {
    test.skip(!deferredOn("text-200"), "200 % text is deferred: run it with E2E_DEFERRED=text-200");
    test.skip(
      info.project.name !== "desktop",
      "the dialog of a layer from 768 px: the desktop project (1280 px) checks it, the phone project the sheet",
    );
    await fixtureBanner(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signInToApp(page, account);
    await unlockFriends(page);
    await textAt200(page);
    await openView(page, LAYER);
    await expectRowsApart(page, "1280x800 dialog at 200 %");
  });
});
