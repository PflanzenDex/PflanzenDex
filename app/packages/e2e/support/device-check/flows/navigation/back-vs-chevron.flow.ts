import { addressCheck, boolCheck } from "../../check";
import { addressOf, addressReached, shownWithin } from "../../check.page";
import { defineFlow } from "../../flow";

// SG-NAV-05 (issue 2937, FX-41 and FX-44): the chevron of a pushed plant page and system Back reach the same parent address. The
// keeper opens a plant from the list, then leaves it once by the chevron ("Zurück zur Sammlung") and once by system Back. Both
// must land on the list the keeper left, with the same address: a chevron that goes elsewhere fails by name.

const CHEVRON = "Zurück zur Sammlung";
const PLANT = 'ul[aria-label="Pflanzen"] a[href^="/collection/plant/"]';
const SHOW_MS = 10_000;
const BACK_MS = 5_000;

export default defineFlow({
  name: "back-vs-chevron",
  title: "The chevron and system Back of a plant page reach the same parent address (SG-NAV-05)",
  screen: "collection-view-plants",
  async run(ctx) {
    const { page } = ctx;
    const list = await addressOf(page);
    const plant = page.locator(PLANT).first();
    const chevron = page
      .getByRole("button", { name: CHEVRON, exact: true })
      .or(page.getByRole("link", { name: CHEVRON, exact: true }))
      .first();

    // Round 1: the chevron.
    await plant.click({ timeout: SHOW_MS });
    const onPlant = await shownWithin(chevron, SHOW_MS);
    ctx.check(
      boolCheck("plant page: the chevron is shown", onPlant, onPlant ? "shown" : "not shown"),
    );
    if (onPlant) await chevron.click();
    await addressReached(page, list, BACK_MS);
    const byChevron = await addressOf(page);
    ctx.check(addressCheck("chevron: the list the keeper left", list, byChevron));

    // Round 2: system Back, after the same step again.
    await plant.click({ timeout: SHOW_MS });
    const again = await shownWithin(chevron, SHOW_MS);
    ctx.check(
      boolCheck("plant page again: the chevron is shown", again, again ? "shown" : "not shown"),
    );
    await page.goBack({ timeout: BACK_MS }).catch(() => null);
    await addressReached(page, list, BACK_MS);
    const byBack = await addressOf(page);
    ctx.check(addressCheck("system Back: the list the keeper left", list, byBack));
    ctx.check(
      boolCheck(
        "chevron and system Back reach the same address",
        byChevron === byBack,
        `chevron ${byChevron}, Back ${byBack}`,
      ),
    );
    ctx.check(
      boolCheck("the list is shown again", await shownWithin(plant, SHOW_MS), "plant rows"),
    );
  },
});
