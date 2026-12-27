import {
  createLocation,
  expect,
  localToday,
  monthDay,
  openPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { createPlant, plantForm } from "../support/new-plant";
import { addressOf, expectAddress, isSplit } from "../support/species-page";
import {
  comesBack,
  heute,
  leadsBack,
  link,
  measure,
  openList,
  openTabLeadsToTheList,
  PLANTS,
  scrollDown,
  scrollTop,
  settled,
  withAPlant,
} from "../support/tab-resume";

// SG-NAV-02 (issue 3216): a tab keeps its state: coming back to it shows the same page, mode and scroll position. Real
// browser: the window is the one scroll view (SG-LIST-02), and the history entries are the browser's own (SG-NAV-05). A new
// account has little data, so the test makes every page taller than the window by a style of its own: what counts is the
// place, not the content. The window stays at least 30 rem high: below that the bottom bar is in the flow and no tab can be
// tapped without scrolling.

test.describe("US-QS-32 · SG-NAV-02 a tab that is chosen again shows what it was left with", () => {
  test("US-QS-32 · SG-NAV-02 Sammlung scrolled, Heute, Sammlung: mode and place are back, and the other way round; the open tab goes to its start and top", async ({
    page,
    account,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, account);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addStyleTag({ content: "main { min-height: 150vh; }" });
    const tab = (name: string) => page.getByRole("link", { name, exact: true }).first().click();
    await settled(page);
    await tab("Sammlung");
    await expectAddress(page, "/collection");
    await page.getByRole("button", { name: "Arten" }).click();
    await expectAddress(page, "/collection?view=species");
    const sammlung = await scrollDown(page, 100);

    await tab("Heute");
    await expectAddress(page, "/today");
    const heuteAt = await scrollDown(page, 40);

    await tab("Sammlung");
    await expectAddress(page, "/collection?view=species");
    await expect.poll(() => scrollTop(page)).toBe(sammlung);

    await tab("Heute");
    await expectAddress(page, "/today");
    await expect.poll(() => scrollTop(page)).toBe(heuteAt);

    // The open tab does not resume: it goes to the start of the tab, and a second tap scrolls to the top (SG-NAV-03).
    await tab("Sammlung");
    await expectAddress(page, "/collection?view=species");
    await expect.poll(() => scrollTop(page)).toBe(sammlung); // the page has arrived, so the tab counts as open
    await tab("Sammlung");
    await expectAddress(page, "/collection?view=plants");
    await scrollDown(page, 100);
    await tab("Sammlung");
    await expect.poll(() => scrollTop(page)).toBe(0);
  });
});

test.describe("US-QS-32 · SG-NAV-02 · SG-NAV-05 the page open above a tab opens again", () => {
  test("US-QS-32 · SG-NAV-02 · SG-NAV-05 a plant page comes back at its place; Back and the chevron lead to the list and on to Heute; the open tab goes to its list", async ({
    page,
    account,
  }) => {
    test.setTimeout(180_000);
    const latin = await withAPlant(page, account);
    await openList(page);
    await comesBack(page, latin);
    await leadsBack(page, latin);
    await openTabLeadsToTheList(page, latin);
  });

  test("US-QS-32 · SG-NAV-05 a Verlauf opened from a plant comes back on the plant's tab; Back walks down one entry at a time", async ({
    page,
    account,
  }) => {
    test.setTimeout(180_000);
    const latin = await withAPlant(page, account);
    await openList(page);
    await openPlant(page, latin);
    // The row "Wachstum und Kurve" of the tab only shows for a plant with a reading.
    await measure(page);
    await page.getByRole("tab", { name: "Verlauf", exact: true }).click();
    const tab = addressOf(page);
    await link(page, "Wachstum und Kurve").click();
    await expect.poll(() => addressOf(page)).toMatch(/page=verlauf/);
    // The address comes first: the tab remembers the page only once it is drawn.
    await expect(page.getByRole("heading", { name: "Verlauf", exact: true })).toBeVisible();
    const verlauf = addressOf(page);
    await heute(page);
    await link(page, "Sammlung").click();
    await expectAddress(page, verlauf);
    await page.goBack();
    await expectAddress(page, tab);
    await page.goBack();
    await expectAddress(page, PLANTS);
    await page.goBack();
    await expectAddress(page, "/today");
  });
});

/** The browser's zone is the device's (the account has none stored): the server takes "today" in the zone the app sends. */
const ZONE = "Europe/Berlin";

// With less motion React draws the view in between two `popstate` listeners of the window, so what a listener of the app
// reads there is already the new view (issue 3281); with motion the view follows later.
test.describe("US-QS-32 · SG-NAV-02 system Back works the same with less motion", () => {
  test.use({ timezoneId: ZONE });
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

  test("US-QS-32 · SG-NAV-02 · SG-NAV-05 a plant page left with system Back stays closed: its tab opens the list", async ({
    page,
    account,
  }) => {
    test.setTimeout(150_000);
    await signIn(page, account);
    await createLocation(page, "Fensterbank");
    await proposeSpecies(page, uniqueLatin("Jubilaria"));
    // Caught on this day four years ago (also there on 29 February), so "Heute" leads to the plant.
    const today = localToday(ZONE);
    const caught = `${today.getUTCFullYear() - 4}-${monthDay(today, 0)}`;
    await plantForm(page).getByLabel("Fangdatum").fill(caught);
    await createPlant(page, { location: "Fensterbank" });
    await page.goto("/today");
    await page.getByRole("link", { name: /Jubiläum$/ }).click();
    await page.getByRole("link", { name: /ist 4 Jahre bei dir/ }).click();
    const plant = page.getByRole("tab", { name: "Überblick", selected: true });
    await expect(plant).toBeVisible();
    await page.goBack();
    await expectAddress(page, "/today/anniversaries");
    await link(page, "Sammlung").click();
    await expectAddress(page, "/collection");
    await expect(plant).toBeHidden();
  });

  test("US-QS-32 · SG-NAV-02 the list scrolled right after system Back keeps that place", async ({
    page,
    account,
  }) => {
    test.skip(
      isSplit(page),
      "from 1024 px the plant page stands beside its list and keeps it open",
    );
    test.setTimeout(150_000);
    const latin = await withAPlant(page, account);
    await openList(page);
    const before = await scrollDown(page, 40);
    const open = async () => {
      await page.getByRole("grid", { name: "Pflanzen" }).getByRole("link", { name: latin }).click();
      await expect(page.getByRole("tab", { name: "Überblick", selected: true })).toBeVisible();
    };
    await open();
    // The person scrolls on as soon as the list is back at its place, sooner than any test step could: the page does it.
    await page.evaluate((at) => {
      const scrollOn = () => {
        if (window.scrollY !== at) return void requestAnimationFrame(scrollOn);
        requestAnimationFrame(() => window.scrollTo({ top: 90, behavior: "instant" }));
      };
      window.addEventListener("popstate", () => requestAnimationFrame(scrollOn), { once: true });
    }, before);
    await page.goBack();
    await expect.poll(() => scrollTop(page)).toBe(90);
    await open();
    await page.goBack();
    await expectAddress(page, PLANTS);
    await expect.poll(() => scrollTop(page)).toBe(90);
  });
});
