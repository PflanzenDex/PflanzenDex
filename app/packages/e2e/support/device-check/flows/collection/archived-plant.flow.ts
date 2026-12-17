import type { Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck, toastCheck } from "../../check";
import { boxesOf, focusOf, toastCountOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// US-QS-32, SG-LIST-03, F-0128: a row of the archive opens the page of the archived plant (SG-NAV-04); the page holds what the
// plant can still do ("Pflanze wiederherstellen" as its one tinted action, "Fangdatum ändern" under "Mehr"). The flow signs in
// as the account of its screen, Ben (`test2`), and Ben's demo archive is empty (the seeded archived cutting of the states profile
// is Clara's, `test3`, so it is never in this archive). So the flow archives the first plant of the list itself (a write), opens
// the archive and its one row, takes a picture of the page, which no register screen shows, and restores the plant: the demo
// seed creates a plant that is missing from its accounts, so a plant left in the archive would break the next seed. The cells of
// a run share the demo account and run in parallel, so one cell at a time runs the whole cycle (`oneAtATime`); two cells would
// archive and restore the same plant.

/** The least height of a touch target (SG-BASE-02, NFR-13). */
const TARGET_PX = 44;

/** Archives the first plant of the list from its page ("Mehr", "Pflanze archivieren") and waits until the write is done. */
async function archiveFirstPlant(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/collection?view=plants`);
  const plant = page.locator('a[href^="/collection/plant/"]').first();
  await plant.waitFor({ timeout: 15_000 });
  await plant.click();
  await page.getByRole("button", { name: "Mehr", exact: true }).click();
  await page.getByRole("menuitem", { name: "Pflanze archivieren", exact: true }).click();
  // The write is done when the list holds the row "„Name“ archiviert · Rückgängig"; a load before that aborts the request.
  await page.getByText("archiviert").first().waitFor({ timeout: 15_000 });
}

/** The page of the archived plant: the size of its restore button, the focus and the toasts; takes the picture "page". */
async function checkPage(ctx: FlowContext): Promise<void> {
  const { page } = ctx;
  const restore = page.getByRole("button", { name: "Pflanze wiederherstellen", exact: true });
  await restore.waitFor({ timeout: 10_000 }).catch(() => undefined);
  await settle(page);
  const box = (await boxesOf({ restore })).restore ?? null;
  ctx.check(
    boolCheck("page: the restore button is shown", box !== null, box ? "shown" : "missing"),
  );
  const tall = box !== null && box.height >= TARGET_PX;
  ctx.check(
    boolCheck(
      `page: the restore button is ${TARGET_PX} px tall`,
      tall,
      box ? `${Math.round(box.height)} px` : "not shown",
    ),
  );
  ctx.check(focusCheck(await focusOf(page)));
  ctx.check(toastCheck(await toastCountOf(page)));
  await ctx.shot("page");
}

/** Restores the plant on its page and checks that the archive says so in place ("wiederhergestellt · Rückgängig"). */
async function restoreAndCheck(ctx: FlowContext): Promise<void> {
  const { page } = ctx;
  const restore = page.getByRole("button", { name: "Pflanze wiederherstellen", exact: true });
  if (await restore.isVisible().catch(() => false)) await restore.click();
  const result = page.getByText("wiederhergestellt").first();
  await result.waitFor({ timeout: 10_000 }).catch(() => undefined);
  const shown = await result.isVisible().catch(() => false);
  ctx.check(
    boolCheck(
      "restore: the page leaves for the archive, which says so in place",
      shown,
      shown ? "restored" : `no result line at ${page.url()}`,
    ),
  );
}

/** One cycle: archive a plant, open its row in the archive, look at its page, restore it. */
async function cycle(ctx: FlowContext): Promise<void> {
  const { page, base } = ctx;
  await archiveFirstPlant(page, base);
  await page.goto(`${base}/collection?view=plants&sheet=archive`);
  const row = page.getByRole("link").filter({ hasText: "Archiviert am" }).first();
  await row.waitFor({ timeout: 15_000 }).catch(() => undefined);
  await settle(page);
  const listed = await row.isVisible().catch(() => false);
  ctx.check(boolCheck("archive: a row is a link", listed, listed ? "shown" : "no row"));
  if (!listed) return;
  await ctx.shot("archive");
  await row.click();
  try {
    await checkPage(ctx);
  } finally {
    // The plant goes back to the collection even when a check above threw, so the seed stays valid.
    await restoreAndCheck(ctx);
  }
}

export default defineFlow({
  name: "archived-plant",
  title: "A row of the archive opens the page of the archived plant (US-QS-32, F-0128)",
  screen: "collection-view-plants-sheet-archive",
  async run(ctx) {
    await oneAtATime(ctx.page, "archived-plant", () => cycle(ctx));
  },
});
