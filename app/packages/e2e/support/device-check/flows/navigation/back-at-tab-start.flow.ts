import { addressCheck, boolCheck } from "../../check";
import { addressOf, pathReached, shownWithin } from "../../check.page";
import { defineFlow } from "../../flow";

// SG-NAV-05 (issue 2786): "Heute" is the first entry of the history, and the start page of every other tab lies directly above it.
// At the start page of a tab other than Heute, system Back goes to "Heute"; at "Heute" Back leaves the app. The flow opens Heute
// as a direct link (the first entry), chooses Sammlung from the navigation, then goes Back twice.

const HOME = "/today";
const COLLECTION = "/collection";
const SHOW_MS = 15_000;
const BACK_MS = 10_000;
const NAV = /^(Navigation unten|Hauptnavigation)$/;

export default defineFlow({
  name: "back-at-tab-start",
  title:
    "Back at a tab start goes to Heute, and Back at Heute leaves the app (SG-NAV-05, issue 2786)",
  screen: "today",
  async run(ctx) {
    const { page, base } = ctx;
    // A fresh history: "/today" is the first entry of the app, with nothing of this cell before it.
    await page.goto("about:blank");
    await page.goto(`${base}${HOME}`);
    const tab = page
      .getByRole("navigation", { name: NAV })
      .getByRole("link", { name: "Sammlung", exact: true })
      .filter({ visible: true })
      .first();
    const shown = await shownWithin(tab, SHOW_MS);
    ctx.check(
      boolCheck("navigation: Sammlung is shown on Heute", shown, shown ? "shown" : "not shown"),
    );
    if (shown) await tab.click();
    const opened = await pathReached(page, COLLECTION, SHOW_MS);
    ctx.check(
      boolCheck("tab switch: Sammlung opens its start page", opened, await addressOf(page)),
    );
    await ctx.shot("sammlung");

    // Back at the tab start: the keeper lands on Heute, not outside the app.
    await page.goBack({ timeout: BACK_MS }).catch(() => null);
    await pathReached(page, HOME, BACK_MS);
    ctx.check(addressCheck("Back at the tab start: Heute", HOME, await addressOf(page)));

    // Back at Heute: the app is left (the page before the first entry, here about:blank).
    await page.goBack({ timeout: BACK_MS }).catch(() => null);
    const url = page.url();
    ctx.check(boolCheck("Back at Heute: the app is left", !url.startsWith(base), url));
  },
});
