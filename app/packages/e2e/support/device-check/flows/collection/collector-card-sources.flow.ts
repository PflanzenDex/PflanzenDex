import type { Locator, Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { boxesOf, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { tried } from "../../plant/steps";

// US-POK-13, SG-TOUCH-01 (issue 3008): the source GBIF of a collector card links to the species page of GBIF, and the link is at
// least 44 px high and wide. The demo cards carry no GBIF key, so the browser adds one to the cards response (a fixture at the
// browser boundary, like the match answers of match.ts): nothing reaches the API, and the key only has to lead to gbif.org/species.

const CARDS = "**/pokedex/cards?*";
const GBIF_KEY = 6;
const LONG_MS = 20_000;
const SHORT_MS = 10_000;
const TOUCH_PX = 44;
const RETRIEVED = {
  count: 1,
  url: "https://api.gbif.org/v1/occurrence/search",
  retrievedAt: "2026-10-16T10:00:00.000Z",
};

/** Every card of the answer gets the key; a card without a count gets the fixture count, so the source row has its data. */
async function withGbifKey(page: Page): Promise<void> {
  await page.route(CARDS, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      cards: Array<{ natureRarity: Record<string, unknown> }>;
    };
    const cards = body.cards.map((card) => ({
      ...card,
      natureRarity: {
        ...card.natureRarity,
        gbifKey: GBIF_KEY,
        occurrences: card.natureRarity["occurrences"] ?? RETRIEVED,
      },
    }));
    await route.fulfill({ response, json: { ...body, cards } });
  });
}

/** Opens the first card and returns its GBIF link, or nothing when a step on the way is missing. */
async function gbifLink({ page, base, check }: FlowContext): Promise<Locator | null> {
  await page.goto(`${base}/collection/cards`);
  await settle(page);
  const opened = await tried(() =>
    page.locator("a[data-species]").first().click({ timeout: LONG_MS }),
  );
  check(boolCheck("card: a tile opens the card page", opened, opened ? "opened" : "missing"));
  if (!opened) return null;
  await settle(page);
  const link = page.getByRole("link", { name: /^GBIF/ }).first();
  const shown = await shownWithin(link, LONG_MS);
  check(boolCheck("sources: GBIF is shown as a link", shown, shown ? "shown" : "missing"));
  return shown ? link : null;
}

const px = (n: number) => `${Math.round(n)}`;

/** SG-TOUCH-01: the link is at least 44 px high and wide. */
async function touchSize({ check }: FlowContext, link: Locator): Promise<void> {
  await link.scrollIntoViewIfNeeded({ timeout: SHORT_MS });
  const box = (await boxesOf({ link }))["link"] ?? null;
  const icon = (await boxesOf({ icon: link.locator("svg").first() }))["icon"] ?? null;
  const touch = box !== null && box.width >= TOUCH_PX - 1 && box.height >= TOUCH_PX - 1;
  const iconSize = icon === null ? "none" : `${px(icon.width)} px`;
  check(
    boolCheck(
      `sources: the GBIF link is at least ${TOUCH_PX} px high and wide`,
      touch,
      box === null ? "not shown" : `${px(box.width)} x ${px(box.height)} px, icon ${iconSize}`,
    ),
  );
}

export default defineFlow({
  name: "collector-card-sources",
  title:
    "Karte Quellen: der Quellen-Link GBIF führt zur Artseite und ist mindestens 44 px hoch und breit (US-POK-13, issue 3008)",
  screen: "collection-cards",
  run: async (ctx) => {
    await withGbifKey(ctx.page);
    const link = await gbifLink(ctx);
    if (!link) return;
    const href = await link.getAttribute("href");
    const address = `https://www.gbif.org/species/${GBIF_KEY}`;
    ctx.check(
      boolCheck(
        `sources: the GBIF link leads to ${address}`,
        href === address,
        href ?? "no address",
      ),
    );
    await touchSize(ctx, link);
    await ctx.shot("collector-card-sources");
  },
});
