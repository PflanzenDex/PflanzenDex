import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { addressOf, shownWithin } from "../../check.page";
import { defineFlow } from "../../flow";

// q-036 (issue 2994): "Neuerungen ansehen" opens the new lines in a dialog with one to three highlights, and its link "Alle
// Neuerungen" is 44 px high or more and leads to the page /account/news. The seen lines are cleared first, so the banner shows.

const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const MAX_HIGHLIGHTS = 3;
const TOUCH_PX = 44;

export default defineFlow({
  name: "news-dialog-highlights",
  title:
    'Neuigkeiten: "Neuerungen ansehen" zeigt bis zu drei Punkte und den Link "Alle Neuerungen" (q-036, issue 2994)',
  screen: "today",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    await page.evaluate(() => localStorage.setItem("pflanzendex.news-seen-lines", "[]"));
    await page.reload();
    await settle(page);

    const open = page.getByRole("button", { name: "Neuerungen ansehen", exact: true });
    const hint = await shownWithin(open, SHORT_MS);
    check(boolCheck('banner: "Neuerungen ansehen" is shown', hint, hint ? "shown" : "not shown"));
    if (!hint) return;
    await open.click({ timeout: SHORT_MS });

    const dialog = page.getByRole("dialog").first();
    await dialog.waitFor({ state: "visible", timeout: SHORT_MS });
    const highlights = await dialog.locator("ul > li").count();
    check(
      boolCheck(
        "dialog: one to three highlights",
        highlights >= 1 && highlights <= MAX_HIGHLIGHTS,
        `${highlights} highlights`,
      ),
    );

    const all = dialog.getByRole("link", { name: "Alle Neuerungen", exact: true });
    await all.scrollIntoViewIfNeeded({ timeout: SHORT_MS });
    const box = await all.boundingBox();
    check(
      boolCheck(
        'link: "Alle Neuerungen" is 44 px high or more',
        box !== null && box.height >= TOUCH_PX,
        box ? `${Math.round(box.height)} px high` : "not shown",
      ),
    );
    await shot("dialog");

    await all.click({ timeout: SHORT_MS });
    const reached = await page.waitForURL(/\/account\/news/, { timeout: LONG_MS }).then(
      () => true,
      () => false,
    );
    check(
      boolCheck('link: "Alle Neuerungen" leads to /account/news', reached, await addressOf(page)),
    );
  },
});
