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
  listed,
  openRequest,
  sideOf,
  todayShown,
  withdrawRequest,
  type Side,
} from "./steps";

// US-SOZ-10 (issue 3041, q-253): the requester changes the counter-offer of an open request, and the owner sees "Gegenangebot
// geändert am <Datum>" on the received request. The screen account is the owner (test2, Ben) and gives the swap offer
// "Philodendron hederaceum". The requester (test3, Clara) sends the request from the friends' offers ("Pflanze anfragen" on the
// offer page), not from her match deck: the match deck is shared with request-hidden-8s-window, and a deck that this round empties
// fails that cell's screen precondition (seed gap). Clara waits out the undo window, changes the counter-offer on her request page
// to her second plant (index 0 is "Offen lassen"), and the owner reads the notice. The request is taken back in the finally block.

const REQUESTER = "test3";
const LOCK = "friends-swap";
const PLANT_INDEX = 1;
const COUNTER_TEXT = "DC Gegenangebot";
const OFFER_TITLE = "Philodendron hederaceum";
const OFFERS_PATH = "/friends/exchange?part=friends";
// The requests an earlier run may have left open: the swap offer, and the gift of the match deck (request-hidden).
const LEFTOVERS = [OFFER_TITLE, "Monstera deliciosa"];

/** The requester sends the swap request for the friend's offer `title`; true when the offer page then shows "Angefragt". */
async function sendOffer(req: Page, base: string, title: string): Promise<boolean> {
  await req.goto(`${base}${OFFERS_PATH}`);
  await settle(req);
  const offer = req
    .locator('main a[href^="/friends/exchange/friend-offers/"]')
    .filter({ hasText: title })
    .first();
  if (!(await offer.isVisible({ timeout: LONG_MS }).catch(() => false))) return false;
  await offer.click({ timeout: SHORT_MS });
  await req.waitForURL(/\/friends\/exchange\/friend-offers\//, { timeout: SHORT_MS });
  await settle(req);
  await req
    .getByRole("button", { name: "Pflanze anfragen", exact: true })
    .click({ timeout: SHORT_MS });
  await req
    .getByRole("form", { name: `Anfrage: ${title}`, exact: true })
    .getByRole("button", { name: "Anfrage senden", exact: true })
    .click({ timeout: SHORT_MS });
  return shownWithin(req.getByText("Angefragt", { exact: true }).first(), LONG_MS);
}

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

/** The swap round: send the request, wait out the undo window, change the counter-offer, read the owner's notice, take it back. */
async function swapRound(ctx: FlowContext, owner: Page, req: Side, title: string): Promise<void> {
  const { base, check, shot } = ctx;
  try {
    const sent = await sendOffer(req.page, base, title);
    check(
      boolCheck(
        "request: the requester sends the swap request from the friends' offers",
        sent,
        sent ? "sent" : "not sent",
      ),
    );
    if (!sent) return;
    await req.page.waitForTimeout(WINDOW_MS);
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
        for (const title of LEFTOVERS) {
          if (await listed(req.page, base, title, 0)) await withdrawRequest(req.page, base, title);
        }
        await swapRound(ctx, page, req, OFFER_TITLE);
      });
    } finally {
      await req.close();
    }
  },
});
