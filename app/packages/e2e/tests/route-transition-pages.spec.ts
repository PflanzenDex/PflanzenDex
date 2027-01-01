import { expect, proposeSpecies, signIn, test, uniqueLatin } from "../support/fixtures";
import { cancelNewPlant } from "../support/new-plant";
import { forget, recordTransitions, seen } from "../support/transition-recorder";
import { openFromEntdecken } from "../support/species-page";
import type { Page } from "@playwright/test";

// US-QS-14 (SG-MOTION-09, SG-NAV-03): a page pushed below a tab slides back in one pop, and a page that opens beside its list
// starts no transition. Real browser, real API; the same recorder as route-transition.spec.ts reads the transitions.

/**
 * The cards of the grid come from the taxonomy tree, which the e2e database does not hold (the grid is empty before the first
 * build). The answer is fixed at the browser boundary with two species, as the device check does (collector-card-sources.flow.ts):
 * a step needs a second card to go to. Nothing reaches the API, and the card page reads the same answer.
 */
const CARD_SPECIES = ["Ficus benjamina", "Ficus lyrata"];

function cardOf(number: number, species: string) {
  return {
    number,
    species,
    state: "missing",
    germanName: null,
    germanNameFull: null,
    summary: null,
    summaryLanguage: null,
    genus: "Ficus",
    genusSpeciesCount: null,
    speciesPoor: false,
    difficulty: null,
    lightZone: null,
    imageUrl: null,
    sourceUrl: null,
    family: "Moraceae",
    order: "Rosales",
    caughtDate: null,
    specimenCount: 0,
    natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
    appRarity: null,
  };
}

/** Signs in and fixes the answer of the collector cards to the two species above. */
async function withCards(page: Page, account: Parameters<typeof signIn>[1]): Promise<void> {
  await signIn(page, account);
  await page.route("**/pokedex/cards?*", (route) =>
    route.fulfill({ json: { cards: CARD_SPECIES.map((s, i) => cardOf(i + 1, s)) } }),
  );
}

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
    await withCards(page, account);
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
    // The proposal leaves the form of a new plant open: it is closed, so that the catalog is reachable.
    await cancelNewPlant(page);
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

/**
 * An address that names no layer, set in the open page without a reload: the history entry and its state stay, and the router
 * is told of the change as a step of zero (`popstate`). The notice of the unknown sheet shows after its hold.
 */
async function unknownSheetOn(page: Page): Promise<void> {
  await page.evaluate(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("sheet", "nope");
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
  });
  await expect(page.locator("[data-sheet-notice]")).toBeVisible({ timeout: 15_000 });
}

test.describe("US-QS-14 a pushed page after the notice of an unknown sheet", () => {
  test("US-QS-14 · SG-MOTION-09 · SG-NAV-03 closing the notice leaves the card a pushed page: Back and a tap on the selected tab are one pop each", async ({
    page,
    account,
  }, info) => {
    test.skip(
      info.project.name !== "mobil",
      "from 1024 px the card opens beside its grid, with no slide",
    );
    test.setTimeout(150_000);
    await recordTransitions(page);
    await withCards(page, account);
    await page.goto("/collection/cards");
    const cards = page.locator("a[data-species]");
    const notice = page.locator("[data-sheet-notice]");
    const close = notice.getByRole("button", { name: "Schließen", exact: true });
    const bar = page.getByRole("navigation", { name: "Navigation unten" });

    // The notice is closed, and Back leaves the card in one pop.
    await cards.first().click();
    await expect(page).toHaveURL(/\/collection\/card\//);
    await unknownSheetOn(page);
    await close.click();
    await expect(notice).toHaveCount(0);
    await expect(page).not.toHaveURL(/sheet=/);
    await forget(page);
    await page.goBack();
    await expect(page).not.toHaveURL(/\/collection\/card\//);
    await expect.poll(() => seen(page)).toEqual(["pop"]);

    // The same, with the tap on the selected tab of the bar.
    await cards.first().click();
    await expect(page).toHaveURL(/\/collection\/card\//);
    await unknownSheetOn(page);
    await close.click();
    await expect(notice).toHaveCount(0);
    await forget(page);
    await bar.getByRole("link", { name: "Sammlung", exact: true }).click();
    await expect(page).not.toHaveURL(/\/collection\/card\//);
    await expect.poll(() => seen(page)).toEqual(["pop"]);
  });
});
