import type { Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";
import {
  LONG_MS,
  SHORT_MS,
  WINDOW_MS,
  cardTitleOf,
  openRequest,
  sendFirstCard,
  sideOf,
  todayShown,
  withdrawRequest,
  type Side,
} from "./steps";

// US-SOZ-10 (issue 3041, q-253): the requester changes the counter-offer of an open request, and the owner sees "Gegenangebot
// geändert am <Datum>" on the received request. The screen account is the owner (test2, Ben) of the swap offer. The requester
// (test3, Clara) sends the card on top of her deck first: Anna's gift (give_away) has no counter-offer, and a sent card leaves the
// deck, so Ben's swap offer comes up next. She waits out the undo window, changes the counter-offer on her request page to her
// second plant (index 0 is "Offen lassen"), and the owner reads the notice. Both requests are taken back in the finally blocks.

const REQUESTER = "test3";
const LOCK = "friends-swap";
const PLANT_INDEX = 1;
const COUNTER_TEXT = "DC Gegenangebot";
// The two cards of the deck. A request that an earlier run left open (its cleanup could not run) hides its card from the deck,
// so both are taken back before the round.
const LEFTOVERS = ["Monstera deliciosa", "Philodendron hederaceum"];

/** The requester changes the counter-offer of the request `title` in place; true when the form closes after the send. */
async function changeCounter(req: Page, base: string, title: string): Promise<boolean> {
  if (!(await openRequest(req, base, title))) return false;
  await req
    .getByRole("button", { name: `Gegenangebot ändern: ${title}`, exact: true })
    .click({ timeout: SHORT_MS });
  await req
    .getByLabel(/^Eigene Pflanze als Gegenangebot/)
    .selectOption({ index: PLANT_INDEX }, { timeout: LONG_MS });
  await req
    .getByRole("textbox", { name: /Was bietest du an/ })
    .fill(COUNTER_TEXT, { timeout: SHORT_MS });
  const send = req.getByRole("button", { name: "Gegenangebot senden", exact: true });
  await send.click({ timeout: SHORT_MS });
  return send.waitFor({ state: "hidden", timeout: LONG_MS }).then(
    () => true,
    () => false,
  );
}

/** The owner's view: the received request shows the notice with today's date. */
async function ownerSees(owner: Page, base: string, title: string): Promise<boolean> {
  if (!(await openRequest(owner, base, title))) return false;
  const notice = owner.getByText(`Gegenangebot geändert am ${todayShown()}`);
  return shownWithin(notice, LONG_MS);
}

/** The swap request on top of the deck: send, wait out the window, change the counter-offer, read the owner's notice. */
async function swapRound(ctx: FlowContext, owner: Page, req: Side, title: string): Promise<void> {
  const { base, check, shot } = ctx;
  try {
    const sentAt = await sendFirstCard(req.page);
    await req.page.waitForTimeout(Math.max(0, WINDOW_MS - (Date.now() - sentAt)));
    const changed = await changeCounter(req.page, base, title);
    check(
      boolCheck(
        "counter: the requester sends the changed counter-offer",
        changed,
        changed ? "sent" : "not sent",
      ),
    );
    if (!changed) return;
    const notice = await ownerSees(owner, base, title);
    check(
      boolCheck(
        `notice: the owner sees "Gegenangebot geändert am ${todayShown()}" (US-SOZ-10)`,
        notice,
        notice ? "shown" : "not shown",
      ),
    );
    await shot("owner-notice");
  } finally {
    const taken = await withdrawRequest(req.page, base, title);
    check(
      boolCheck(
        "cleanup: the requester takes the swap request back",
        taken,
        taken ? "withdrawn" : "open",
      ),
    );
  }
}

/** One round: the gift on top leaves the deck, the swap offer comes up, and the swap round runs on it. */
async function round(ctx: FlowContext, owner: Page, req: Side, gift: string): Promise<void> {
  const { base, check } = ctx;
  try {
    await sendFirstCard(req.page);
    await settle(req.page);
    const swap = await cardTitleOf(req.page);
    check(
      boolCheck(
        "deck: the next card is a swap offer (its counter-offer can change)",
        swap !== null && swap !== gift,
        swap ?? "none",
      ),
    );
    if (swap === null || swap === gift) return;
    await swapRound(ctx, owner, req, swap);
  } finally {
    const taken = await withdrawRequest(req.page, base, gift);
    check(
      boolCheck(
        "cleanup: the requester takes the gift request back",
        taken,
        taken ? "withdrawn" : "open",
      ),
    );
  }
}

export default defineFlow({
  name: "counter-offer-changed-notice",
  title:
    'Gegenangebot geändert: der Gebende sieht "Gegenangebot geändert am <Datum>" (US-SOZ-10, q-253, issue 3041)',
  screen: "friends-exchange-request-page",
  run: async (ctx) => {
    const { page, base, check } = ctx;
    await settle(page);
    const req = await sideOf(ctx, REQUESTER);
    if (!req) {
      check(boolCheck("requester: the requester signs in", false, `no sign-in for ${REQUESTER}`));
      return;
    }
    try {
      await oneAtATime(page, LOCK, async () => {
        for (const title of LEFTOVERS) await withdrawRequest(req.page, base, title);
        await req.page.goto(`${base}/friends/match`);
        await settle(req.page);
        const gift = await cardTitleOf(req.page);
        check(boolCheck("deck: the first card shows its plant", gift !== null, gift ?? "none"));
        if (gift !== null) await round(ctx, page, req, gift);
      });
    } finally {
      await req.close();
    }
  },
});
