import type { BrowserContext, Page } from "@playwright/test";
import { openScreen, settle } from "../../one-screen/fit";
import type { Screen } from "../../one-screen/register";
import { pageFacts } from "./facts.page";
import type { Moves } from "./facts.types";
import { HEADING_ONLY, settleRendered } from "./facts.wait";

// Browser side of the navigation check (US-QS-32, issue 2748): the ways out of a page, tried as the keeper tries them: the back
// chevron of a page opened by its address, Back of the browser after the page was opened from its parent inside the app, the same
// after a reload, and Escape on a sheet. A way that cannot be tried (no link or opener from the parent) is left `null`.

/** The screen to leave: where the app runs (`base`), its register entry, the address it shows (`at`) and its parent. */
export interface Door {
  base: string;
  screen: Screen;
  at: string;
  parent: string;
}

const addressOf = (page: Page): string => {
  const url = new URL(page.url());
  return url.pathname + url.search;
};

/**
 * The page opened inside the app, from its parent: by the steps of the register entry (a click on a row or a link), or by the
 * link (or the opener of a sheet) that the parent shows for it. Returns false when there is no such way.
 */
async function arrive(page: Page, door: Door): Promise<boolean> {
  const { base, screen, at, parent } = door;
  if (screen.steps?.length) {
    await openScreen(page, base, screen);
    // Steps that leave the address as it was (a menu, an alert) open nothing inside the app: the screen was opened by its address.
    const start = new URL(base + screen.path);
    return addressOf(page) === at && start.pathname + start.search !== at;
  }
  // A parent with an id that the register cannot know (`*`) is reached by the steps only.
  if (parent.includes("*")) return false;
  await page.goto(base + parent);
  await settle(page);
  await settleRendered(page, HEADING_ONLY);
  const sheet = new URL(base + at).searchParams.get("sheet");
  const opener = sheet ? page.locator(`[id="${sheet}-opener"]`) : page.locator(`a[href="${at}"]`);
  if ((await opener.count()) === 0) return false;
  // A link that the parent holds but the keeper cannot press (hidden, covered) is no way in.
  const pressed = await opener
    .first()
    .click({ timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (!pressed) return false;
  await settle(page);
  return addressOf(page) === at;
}

/** Back of the browser, then the address it lands on (a leave of the app lands on `about:blank`). */
async function goBack(page: Page): Promise<string> {
  await page.goBack({ waitUntil: "commit" }).catch(() => undefined);
  await settle(page);
  return page.url() === "about:blank" ? "about:blank" : addressOf(page);
}

/** The chevron of a freshly opened page, clicked: its name, where it lands, and the title of the page it lands on. */
async function chevronMove(context: BrowserContext, door: Door, moves: Moves): Promise<void> {
  const page = await context.newPage();
  try {
    await page.goto(door.base + door.at);
    await settle(page);
    await settleRendered(page, { bar: false, chevron: true });
    const facts = await pageFacts(page);
    if (!facts.back) return;
    moves.label = facts.back.label;
    await page
      .locator("[data-page-header] [aria-label^='Zurück']")
      .first()
      .click({ timeout: 8000 });
    await settle(page);
    moves.chevron = addressOf(page);
    // A parent that is a sheet (the layer of a plant) is titled by its dialog, a page by its heading.
    await settleRendered(page, HEADING_ONLY);
    const landed = await pageFacts(page);
    moves.parentTitle = landed.dialogs[0]?.title ?? landed.heading;
  } finally {
    await page.close();
  }
}

/** Back after the page was opened inside the app, and after that and a reload. */
async function backMoves(context: BrowserContext, door: Door, moves: Moves): Promise<void> {
  for (const reload of [false, true]) {
    const page = await context.newPage();
    try {
      if (!(await arrive(page, door))) return;
      if (reload) {
        await page.reload();
        await settle(page);
      }
      moves[reload ? "reload" : "back"] = await goBack(page);
    } finally {
      await page.close();
    }
  }
}

/** Escape on the open sheet of the page: where the address lands and how many dialogs stay open. */
async function escapeMove(page: Page, moves: Moves): Promise<void> {
  // A menu or a list that is open in the sheet takes the first Escape (it closes itself): the sheet gets the next one.
  const popup = page.locator("[role=menu]:visible, [role=listbox]:visible");
  if ((await popup.count()) > 0) {
    await page.keyboard.press("Escape");
    await settle(page);
  }
  await page.keyboard.press("Escape");
  await settle(page);
  const after = await pageFacts(page);
  moves.escape = { address: after.address, open: after.dialogs.length };
}

/** What the register says about the screen that is open: where it is run, its entry and its parent (`null`: no way out to try). */
export interface Target {
  base: string;
  screen: Screen;
  parent: string | null;
}

/**
 * The moves of one screen (US-QS-32, SG-NAV-05): a page tries its chevron and Back, a sheet Escape and Back. `page` shows the
 * screen as opened by the register; a screen without a parent (a page of a destination itself) has no way out to try.
 */
export async function movesOf(page: Page, context: BrowserContext, target: Target): Promise<Moves> {
  const moves: Moves = {
    ...{ chevron: null, back: null, reload: null },
    ...{ label: null, parentTitle: null, escape: null },
  };
  if (target.parent === null) return moves;
  const facts = await pageFacts(page);
  const door: Door = { ...target, at: facts.address, parent: target.parent };
  if (facts.dialogs.length > 0) await escapeMove(page, moves);
  else await chevronMove(context, door, moves);
  await backMoves(context, door, moves);
  return moves;
}
