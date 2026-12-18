import type { Locator } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { layerOf } from "../../../fixtures";
import { boolCheck, focusCheck, liveCheck } from "../../check";
import { focusOf, liveTextsOf, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// US-EQU-08, issue 1977 (issue 2878, item 6): "Gekauft" on an open equipment wish opens the device form with the wish's name;
// saving creates the device, and only then the wish moves to "Gekauft". The flow makes its own wish "DC <code>" and buys it;
// the seed resets the wishes and the devices named 'DC %' (resetDeviceCheckRows), so every run starts from the same list.

const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const WISH_OPEN = "Geräte-Wunsch erfassen";
const DEVICE_LAYER = "Neues Gerät";

type Page = FlowContext["page"];

/** The count on the "Gekauft (N)" segment of the wishes, or -1 when the segment is not on screen. */
async function boughtCountOf(page: Page): Promise<number> {
  const label = await page
    .getByRole("button", { name: /^Gekauft \(\d+\)$/ })
    .first()
    .textContent({ timeout: SHORT_MS })
    .catch(() => null);
  const count = /\((\d+)\)/.exec(label ?? "");
  return count ? Number(count[1]) : -1;
}

/** Opens the wish form from its control and saves a wish called `name`; true when the form closed (the wish was saved). */
async function createWish(ctx: FlowContext, name: string): Promise<boolean> {
  const { page } = ctx;
  await page.getByRole("button", { name: WISH_OPEN, exact: true }).click({ timeout: SHORT_MS });
  const layer = layerOf(page, WISH_OPEN);
  await layer
    .getByRole("combobox", { name: "Art des Wunsches", exact: true })
    .selectOption({ index: 1 }, { timeout: SHORT_MS })
    .catch(() => undefined);
  await layer
    .getByRole("textbox", { name: /^Name des Wunsches/ })
    .fill(name, { timeout: SHORT_MS })
    .catch(() => undefined);
  await layer
    .getByRole("button", { name: "Wunsch sichern", exact: true })
    .click({ timeout: SHORT_MS })
    .catch(() => undefined);
  return layer.waitFor({ state: "hidden", timeout: LONG_MS }).then(
    () => true,
    () => false,
  );
}

/** Creates the wish `name` and checks that it is listed as open with its Gekauft control; returns that control. */
async function makeWish(ctx: FlowContext, name: string): Promise<Locator> {
  const { page } = ctx;
  const closed = await createWish(ctx, name);
  ctx.check(
    boolCheck("wish: the wish form closes after the save", closed, closed ? "closed" : "open"),
  );
  await settle(page);
  const buy = page.getByRole("button", { name: `Gekauft: ${name}`, exact: true });
  ctx.check(
    boolCheck(
      "wish: the new wish is listed as open with its Gekauft control",
      await shownWithin(buy, LONG_MS),
      "shown",
    ),
  );
  await ctx.shot("wish");
  return buy;
}

/** The device form of the bought wish opens with the wish name; a light zone is chosen (a lamp needs one). */
async function checkDeviceForm(ctx: FlowContext, layer: Locator, name: string): Promise<void> {
  const formShown = await shownWithin(layer, LONG_MS);
  ctx.check(
    boolCheck(
      "buy: Gekauft opens the device form",
      formShown,
      formShown ? DEVICE_LAYER : "not shown",
    ),
  );
  const value = await layer
    .getByRole("textbox", { name: "Name", exact: true })
    .inputValue({ timeout: SHORT_MS })
    .catch(() => "");
  ctx.check(boolCheck("buy: the device form carries the wish name", value === name, value));
  // The first zone of the account is chosen; a refusal stays visible in the shot.
  const zoned = await layer
    .getByRole("combobox", { name: "Lichtzone", exact: true })
    .selectOption({ index: 1 }, { timeout: SHORT_MS })
    .then(
      () => true,
      () => false,
    );
  ctx.check(
    boolCheck(
      "buy: the device form offers a light zone to choose",
      zoned,
      zoned ? "a zone chosen" : "no zone in the list",
    ),
  );
  await ctx.shot("device-form");
}

/** Saves the device form and waits for the layer to close; only this save marks the wish as bought. */
async function saveDevice(page: Page, layer: Locator): Promise<void> {
  await layer
    .getByRole("button", { name: "Gerät sichern", exact: true })
    .click({ timeout: SHORT_MS })
    .catch(() => undefined);
  await layer.waitFor({ state: "hidden", timeout: LONG_MS }).catch(() => undefined);
  await settle(page);
}

/** After the save: the bought count goes up by one, the announcement is made, focus is kept, the wish leaves the open list. */
async function checkBought(
  ctx: FlowContext,
  buy: Locator,
  said: string,
  boughtBefore: number,
): Promise<void> {
  const { page } = ctx;
  // The bought count goes up by one only when the save marked this wish (the "Gekauft (N)" segment of the wishes).
  const boughtAfter = boughtBefore + 1;
  ctx.check(
    boolCheck(
      "buy: the save marks the wish as bought (the Gekauft count goes up by one)",
      await shownWithin(
        page.getByRole("button", { name: `Gekauft (${boughtAfter})`, exact: true }),
        LONG_MS,
      ),
      `count ${boughtBefore} -> ${boughtAfter}`,
    ),
  );
  await page
    .waitForFunction(
      (text) =>
        Array.from(document.querySelectorAll("[aria-live]")).some((el) =>
          (el.textContent ?? "").replace(/\s+/g, " ").trim().includes(text),
        ),
      said,
      { timeout: LONG_MS },
    )
    .catch(() => undefined);
  ctx.check(liveCheck(await liveTextsOf(page), said));
  ctx.check(focusCheck(await focusOf(page)));
  ctx.check(
    boolCheck(
      "buy: the bought wish leaves the open list",
      !(await buy.isVisible().catch(() => false)),
      "gone from the open list",
    ),
  );
  await ctx.shot("bought");
}

export default defineFlow({
  name: "wish-bought-device",
  title:
    "Gekauft auf einem Geräte-Wunsch: das Gerät ist vorausgefüllt, das Sichern erfasst es und vermerkt den Kauf",
  screen: "collection-view-equipment-sheet-wishes",
  run: async (ctx) => {
    const { page, base } = ctx;
    const name = `DC ${Date.now().toString(36).slice(-5)}`;
    // The announcement of a saved device whose wish moved to "Gekauft" (record.savedBought, use-record.ts).
    const said = `Gerät „${name}“ gesichert, der Wunsch ist als gekauft vermerkt.`;
    await oneAtATime(page, "wish-bought-device", async () => {
      await page.goto(`${base}/collection?view=equipment&sheet=wishes`);
      await settle(page);
      const buy = await makeWish(ctx, name);
      const boughtBefore = await boughtCountOf(page);
      await buy.click({ timeout: SHORT_MS });
      const layer = layerOf(page, DEVICE_LAYER);
      await checkDeviceForm(ctx, layer, name);
      await saveDevice(page, layer);
      await checkBought(ctx, buy, said, boughtBefore);
    });
  },
});
