import {
  createLocation,
  expect,
  openPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { createPlant } from "../support/new-plant";
import type { Page } from "@playwright/test";

// US-QS-14 (SG-MOTION-09) and US-QS-33 (SG-MOTION-02): a page pushed below a tab slides in and out again, and nothing moves while
// the person asked for less motion. Real browser, real API: the page of a plant is the pushed page; the test reads the view
// transitions that the browser was asked to start (`document.startViewTransition`) and the marker that the router set for each.

/** Records the marker of the root (`data-route-transition`) at every call of `document.startViewTransition`. */
async function recordTransitions(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    const scope = window as unknown as { seenTransitions: string[]; transitionsRecorded: boolean };
    scope.seenTransitions = seen;
    const doc = document as unknown as {
      startViewTransition?: (update?: () => unknown) => unknown;
    };
    const original = doc.startViewTransition?.bind(document);
    if (!original) return;
    scope.transitionsRecorded = true;
    doc.startViewTransition = (update) => {
      seen.push(document.documentElement.dataset["routeTransition"] ?? "");
      return original(update);
    };
  });
}

const seen = (page: Page) =>
  page.evaluate(() => (window as unknown as { seenTransitions: string[] }).seenTransitions);
const forget = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { seenTransitions: string[] }).seenTransitions.length = 0;
  });

/** A signed-in account with one plant; the recorder is on before the first page loads. */
async function withPlant(page: Page, account: Parameters<typeof signIn>[1]): Promise<string> {
  const latin = uniqueLatin("Gleitia");
  await recordTransitions(page);
  await signIn(page, account);
  await createLocation(page, "Fensterbank");
  await proposeSpecies(page, latin);
  await createPlant(page, { location: "Fensterbank" });
  return latin;
}

test.describe("US-QS-14 the page of a plant slides in and out", () => {
  test("US-QS-14 · SG-MOTION-09 opening the page of a plant is a push, Back is a pop, and the tab switch before it starts no transition", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "from 1024 px the page opens beside its list, with no slide",
    );
    test.setTimeout(150_000);
    const latin = await withPlant(page, account);
    expect(await page.evaluate(() => "startViewTransition" in document)).toBe(true);
    await forget(page);

    // The switches between two tabs of the bar cut: no transition starts for them.
    const bar = page.getByRole("navigation", { name: "Navigation unten" });
    await bar.getByRole("link", { name: "Heute", exact: true }).click();
    await expect(page).toHaveURL(/\/today/);
    await bar.getByRole("link", { name: "Sammlung", exact: true }).click();
    await expect(page.getByRole("grid", { name: "Pflanzen" })).toBeVisible();
    expect(await seen(page)).toEqual([]);

    // The plant page is pushed below the tab; Back leaves it.
    await page.getByRole("grid", { name: "Pflanzen" }).getByRole("link", { name: latin }).click();
    await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
    await expect.poll(() => seen(page)).toEqual(["push"]);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
    await expect.poll(() => seen(page)).toEqual(["push", "pop"]);
    // The marker is gone once the transition has finished.
    await expect(page.locator("html")).not.toHaveAttribute("data-route-transition", /.+/);
  });
});

test.describe("US-QS-33 reduced motion starts no view transition", () => {
  test.use({ reducedMotion: "reduce" });

  test("US-QS-33 · SG-MOTION-02 with reduced motion the page of a plant opens and closes at once: no view transition starts and the root gets no marker", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "from 1024 px the page opens beside its list, with no slide",
    );
    test.setTimeout(150_000);
    const latin = await withPlant(page, account);
    // The recorder is in place: the browser has the API, and our wrapper sits on it (the test is not vacuous).
    expect(
      await page.evaluate(
        () => (window as unknown as { transitionsRecorded?: boolean }).transitionsRecorded,
      ),
    ).toBe(true);
    await forget(page);

    await openPlant(page, latin);
    await expect(page).toHaveURL(/\/collection\/plant\//);
    await expect(page.locator("html")).not.toHaveAttribute("data-route-transition", /.+/);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
    expect(await seen(page)).toEqual([]);
    await expect(page.locator("html")).not.toHaveAttribute("data-route-transition", /.+/);
  });
});
