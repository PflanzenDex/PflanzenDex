import { expect, proposeSpecies, signIn, test, uniqueLatin } from "../support/fixtures";
import { forget, recordTransitions, seen } from "../support/transition-recorder";
import { openFromEntdecken } from "../support/species-page";

// US-QS-14 (SG-MOTION-09, SG-NAV-03): a page pushed below a tab slides back in one pop, and a page that opens beside its list
// starts no transition. Real browser, real API; the same recorder as route-transition.spec.ts reads the transitions.

test.describe("US-QS-14 a collector card slides back", () => {
  test("US-QS-14 · SG-MOTION-09 · SG-NAV-03 a step to the next card starts no transition, and Back or a tap on the selected tab from it is one pop", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "from 1024 px the card opens beside its grid, with no slide",
    );
    test.setTimeout(150_000);
    await recordTransitions(page);
    await signIn(page, account);
    await page.goto("/collection/cards");
    const cards = page.locator("a[data-species]");
    const next = page.getByRole("button", { name: "Nächste Karte" });
    const bar = page.getByRole("navigation", { name: "Navigation unten" });

    // A step replaces the entry of the card: it starts no transition; Back leaves the card in one pop.
    await cards.first().click();
    await expect(page).toHaveURL(/\/collection\/card\//);
    const opened = page.url();
    await forget(page);
    await next.click();
    await expect.poll(() => page.url()).not.toBe(opened);
    expect(await seen(page)).toEqual([]);
    await page.goBack();
    await expect(page).not.toHaveURL(/\/collection\/card\//);
    await expect.poll(() => seen(page)).toEqual(["pop"]);
    await expect(page.locator("html")).not.toHaveAttribute("data-route-transition", /.+/);

    // The same after a step: a tap on the selected tab of the bar brings the grid back in one pop.
    await cards.first().click();
    await expect(page).toHaveURL(/\/collection\/card\//);
    const again = page.url();
    await next.click();
    await expect.poll(() => page.url()).not.toBe(again);
    await forget(page);
    await bar.getByRole("link", { name: "Sammlung", exact: true }).click();
    await expect(page).not.toHaveURL(/\/collection\/card\//);
    await expect.poll(() => seen(page)).toEqual(["pop"]);
    await expect(page.locator("html")).not.toHaveAttribute("data-route-transition", /.+/);
  });
});

test.describe("US-QS-14 a page beside its list from 1024 px", () => {
  test("US-QS-14 · SG-MOTION-09 · SG-NAV-03 a species page beside its list starts no transition on Back or a tap on its tab, also after a search in the list", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "desktop",
      "below 1024 px the page is a page of its own and slides",
    );
    test.setTimeout(150_000);
    await recordTransitions(page);
    await signIn(page, account);
    const latin = uniqueLatin("Gleitia");
    await proposeSpecies(page, latin);
    // The search of the catalog keeps its mark on the list; the page opens beside the list.
    await openFromEntdecken(page, latin);
    await forget(page);

    await page.goBack();
    await expect(page).not.toHaveURL(/\/discover\/species\//);
    expect(await seen(page)).toEqual([]);

    await page.getByRole("button", { name: latin }).click();
    await expect(page).toHaveURL(/\/discover\/species\//);
    await forget(page);
    const tabs = page.getByRole("navigation", { name: "Hauptnavigation" });
    await tabs.getByRole("link", { name: "Entdecken", exact: true }).click();
    await expect(page).not.toHaveURL(/\/discover\/species\//);
    expect(await seen(page)).toEqual([]);
  });
});
