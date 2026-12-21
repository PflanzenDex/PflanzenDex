import type { Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";
import {
  LONG_MS,
  UNDO_MS,
  WINDOW_MS,
  type Side,
  cardTitleOf,
  listed,
  sendFirstCard,
  sideOf,
  withdrawRequest,
} from "./steps";

// q-254 (issue 3041): a request sent from the match deck is hidden from its owner during the 8 s undo window and shows in the
// owner's requests after it. The requester is the screen account (test3, the first card of Clara's deck). The owner is the giver
// of that card, read from its byline ("Von <name>"), and signed in in its own context: the top card is Anna's Monstera (test)
// or Ben's Philodendron (test2), whichever the deck shows first. The request is taken back in the finally block, so the next
// cell finds the card again.

const LOCK = "friends-swap";

/** The demo account of a giver, by the first word of the byline name. */
const ACCOUNT_OF_GIVER: Record<string, string> = { Anna: "test", Ben: "test2" };

/** The name on the byline of the top card ("Von <name>"); null when the page shows none. */
async function giverOf(page: Page): Promise<string | null> {
  const text = await page.locator("body").innerText();
  const match = /Von ([^·\n]+?)\s*(?:·|$)/m.exec(text);
  return match?.[1]?.trim() ?? null;
}

/** The window as the owner sees it: nothing inside the 8 s undo window, the request once the window has closed. */
async function windowChecks(ctx: FlowContext, owner: Side, title: string): Promise<void> {
  const { page, base, check } = ctx;
  const sentAt = await sendFirstCard(page);
  const early = await listed(owner.page, base, title, 0);
  const elapsed = Date.now() - sentAt;
  check(
    boolCheck(
      "window: the owner's look falls inside the 8 s undo window",
      elapsed < UNDO_MS,
      `${elapsed} ms after the send`,
    ),
  );
  check(
    boolCheck(
      "window: the owner does not see the request inside the undo window (q-254)",
      !early,
      early ? "listed" : "not listed",
    ),
  );
  await page.waitForTimeout(Math.max(0, WINDOW_MS - (Date.now() - sentAt)));
  const later = await listed(owner.page, base, title, LONG_MS);
  check(
    boolCheck(
      "window: the owner sees the request once the window has closed",
      later,
      later ? "listed" : "not listed",
    ),
  );
  await ctx.shot("after-window");
}

/** Takes the request back on the requester's page; a request that stays open is reported. */
async function takeBack(ctx: FlowContext, title: string): Promise<void> {
  const taken = await withdrawRequest(ctx.page, ctx.base, title);
  ctx.check(
    boolCheck("cleanup: the requester takes the request back", taken, taken ? "withdrawn" : "open"),
  );
}

export default defineFlow({
  name: "request-hidden-8s-window",
  title:
    "Eine Anfrage ist dem Gegenüber erst nach dem 8-Sekunden-Fenster sichtbar (q-254, issue 3041)",
  screen: "friends-match-card",
  run: async (ctx) => {
    const { page, check } = ctx;
    await settle(page);
    await oneAtATime(page, LOCK, async () => {
      const title = await cardTitleOf(page);
      check(boolCheck("deck: the first card shows its plant", title !== null, title ?? "none"));
      if (title === null) return;
      const giver = await giverOf(page);
      const account = giver ? ACCOUNT_OF_GIVER[giver.split(" ")[0] ?? ""] : undefined;
      check(
        boolCheck(
          "owner: the giver of the first card has a demo account",
          account !== undefined,
          giver ?? "no byline",
        ),
      );
      if (account === undefined) return;
      const owner = await sideOf(ctx, account);
      if (!owner) {
        check(
          boolCheck("owner: the owner of the card signs in", false, `no sign-in for ${account}`),
        );
        return;
      }
      try {
        try {
          await windowChecks(ctx, owner, title);
        } finally {
          await takeBack(ctx, title);
        }
      } finally {
        await owner.close();
      }
    });
  },
});
