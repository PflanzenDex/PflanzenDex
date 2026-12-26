import type { Page } from "@playwright/test";
import {
  VIEWS,
  VIEW_GROUPS,
  addTextSpacing,
  layoutProblems,
  openView,
  signInToApp,
  tooltips,
} from "../../../support/display/display";
import { addLocation, expect, listRow, test } from "../../../support/fixtures";
import type { TestAccount } from "../../../support/account";
import { deferredOn } from "../../../support/deferred";

// US-QS-12: enlarge and adapt the display without losing content. Every view of a fresh account is measured in the
// real browser; the standing criteria hold for every view added to VIEWS later (FR-QG-10 item 11).
// The 320 CSS px, 400 % zoom, orientation and text-spacing checks are deferred (owner decision 2026-12-25, US-QG-02): they
// run with E2E_DEFERRED=zoom-400, orientation or text-spacing. The 200 % text checks are in text-200.spec.ts. The 360 px
// layout stays in the one-screen gate (360 x 640), and the 1.4.13 tooltip check stays in the blocking run.

/** Signs in and gives the account light zones and a location with a long name, so lists and cards are measured, not only empty states. */
async function signInWithSomeData(page: Page, account: TestAccount): Promise<void> {
  await signInToApp(page, account);
  await openView(page, "/light");
  await page.getByRole("button", { name: "Standard-Lichtzonen übernehmen" }).click();
  // The zones are paged by the free height (US-QS-19): on a short window the first page may end before Zone 2, so the
  // check names the first zone, which is always on the first page.
  await expect(listRow(page, "Zone 1")).toBeVisible();
  await addLocation(page);
  const form = page.getByRole("form", { name: "Standort anlegen" });
  await form.getByLabel("Name").fill("Fensterbank im Schlafzimmer nach Südsüdwest");
  await form.getByLabel("Lichtzone").selectOption({ label: "Zone 3" });
  await page.locator("button[data-form-bar]", { hasText: "Anlegen" }).click();
  await expect(listRow(page, "Fensterbank im Schlafzimmer")).toBeVisible();
}

/** Opens every view and collects its layout problems, after an optional preparation (for example a stylesheet). */
async function problemsInEveryView(page: Page, prepare?: () => Promise<unknown>) {
  const found: Record<string, string[]> = {};
  for (const view of VIEWS) {
    await openView(page, view);
    if (prepare) await prepare();
    const problems = await layoutProblems(page);
    if (problems.length > 0) found[view] = problems;
  }
  return found;
}

// Every test opens all views: more than the default minute.
test.describe.configure({ timeout: 180_000 });

test.describe("US-QS-12 adaptable display: reflow, zoom and orientation", () => {
  test("US-QS-12 every view works at 320 CSS px without sideways scrolling or cut-off content (1.4.10)", async ({
    page,
    account,
  }, info) => {
    test.skip(!deferredOn("zoom-400"), "320 CSS px is deferred: run it with E2E_DEFERRED=zoom-400");
    test.skip(info.project.name !== "mobil", "phone width; the desktop project checks 400 % zoom");
    await page.setViewportSize({ width: 320, height: 640 });
    await signInWithSomeData(page, account);
    expect(await problemsInEveryView(page)).toEqual({});
  });

  test("US-QS-12 every view works at 400 % zoom of a 1280 px window (1.4.4, 1.4.10)", async ({
    page,
    account,
  }, info) => {
    test.skip(!deferredOn("zoom-400"), "400 % zoom is deferred: run it with E2E_DEFERRED=zoom-400");
    test.skip(info.project.name !== "desktop", "zoom is a desktop browser setting");
    // 400 % of a 1280 × 1024 window leaves 320 × 256 CSS px: the same layout the browser zoom produces.
    await page.setViewportSize({ width: 320, height: 256 });
    await signInWithSomeData(page, account);
    expect(await problemsInEveryView(page)).toEqual({});
  });

  for (const [orientation, width, height] of [
    ["portrait", 412, 915],
    ["landscape", 915, 412],
  ] as const) {
    test(`US-QS-12 every view works in ${orientation}, nothing locks the orientation (1.3.4)`, async ({
      page,
      account,
    }, info) => {
      test.skip(
        !deferredOn("orientation"),
        "orientation is deferred: run it with E2E_DEFERRED=orientation",
      );
      test.skip(info.project.name !== "mobil", "orientation is a phone setting");
      await signInWithSomeData(page, account);
      await page.setViewportSize({ width, height });
      expect(await problemsInEveryView(page)).toEqual({});
      const link = page.locator("link[rel='manifest']");
      const manifest = (await link.count()) > 0 ? await link.getAttribute("href") : null;
      if (manifest) {
        const body = (await (await page.request.get(manifest)).json()) as { orientation?: string };
        expect(body.orientation ?? "any").toBe("any");
      }
    });
  }
});

test.describe("US-QS-12 adaptable display: text spacing and tooltips", () => {
  test("US-QS-12 user text spacing neither overlaps nor cuts off text in any view (1.4.12)", async ({
    page,
    account,
  }) => {
    test.skip(
      !deferredOn("text-spacing"),
      "text spacing is deferred: run it with E2E_DEFERRED=text-spacing",
    );
    await signInWithSomeData(page, account);
    const spacing = () => addTextSpacing(page);
    expect(await problemsInEveryView(page, spacing)).toEqual({});
  });

  for (const { name, views } of VIEW_GROUPS) {
    test(`US-QS-12 no view shows content on hover or focus that cannot be dismissed, ${name} (1.4.13)`, async ({
      page,
      account,
    }) => {
      // No view uses tooltips today. A future tooltip must close on Esc, stay while hovered and not time out;
      // this test then gets replaced by one that checks exactly that.
      await signInWithSomeData(page, account);
      for (const view of views) {
        await openView(page, view);
        expect.soft(await tooltips(page), view).toEqual([]);
      }
    });
  }
});
