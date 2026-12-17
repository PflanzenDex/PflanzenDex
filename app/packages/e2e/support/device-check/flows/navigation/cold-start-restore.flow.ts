import { addressCheck, boolCheck } from "../../check";
import { addressOf, addressReached, shownWithin } from "../../check.page";
import { defineFlow } from "../../flow";

// SG-NAV-02, SG-SYS-02 (issue 2785): a cold start of the app (a new page load of the root address "/") restores the tab and the
// page the keeper left, within 8 h. The screen is the plant list; the keeper leaves it on that page, and a new load of "/" must
// bring the list back, not "Heute". The 8 h expiry is not part of this flow.

const PLANTS = 'ul[aria-label="Pflanzen"]';
const RESTORE_MS = 15_000;

export default defineFlow({
  name: "cold-start-restore",
  title:
    "A cold start restores the tab and the page the keeper left (SG-NAV-02, SG-SYS-02, issue 2785)",
  screen: "collection-view-plants",
  async run(ctx) {
    const { page, base } = ctx;
    const left = await addressOf(page);
    // The cold start: a new page load of the start address, as the installed app opens it.
    await page.goto(`${base}/`);
    await addressReached(page, left, RESTORE_MS);
    ctx.check(
      addressCheck("cold start: the page the keeper left comes back", left, await addressOf(page)),
    );
    const shown = await shownWithin(page.locator(PLANTS), RESTORE_MS);
    ctx.check(
      boolCheck("cold start: the plant list is shown", shown, shown ? "shown" : "not shown"),
    );
    await ctx.shot("restored");
  },
});
