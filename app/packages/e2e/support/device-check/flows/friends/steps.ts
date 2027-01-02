import type { Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import type { FlowContext } from "../../flow";

// The helpers of the swap flows of issue 3041 (request-hidden-8s-window, counter-offer-changed-notice). A swap request is real
// here: the flow sends it from the match deck of the requester, lets its undo window close, and takes it back on the requester's
// request page in the finally block, so the next cell finds the card in the deck again. The second account of a flow signs in in
// its own browser context.

export const SHORT_MS = 10_000;
export const LONG_MS = 20_000;
/** The undo window of a sent request is 8 s; the flows wait a little longer, so the request is real when they look again. */
export const WINDOW_MS = 12_000;
/** The undo window of a sent request, as the server closes it. */
export const UNDO_MS = 8_000;
export const REQUESTS_PATH = "/friends/exchange?part=requests";

/** A page of another demo account in its own browser context; `close` ends that context. */
export interface Side {
  page: Page;
  close: () => Promise<void>;
}

/** A page of another demo account, signed in in its own context; null when the account has no sign-in. */
export async function sideOf(ctx: FlowContext, account: string): Promise<Side | null> {
  const state = await ctx.signedIn(account);
  if (!state) return null;
  const context = await ctx.browser.newContext({ locale: "de-DE", storageState: state });
  const page = await context.newPage();
  return { page, close: () => context.close() };
}

/** The plant of the first card of the match deck, read from its "Mehr: <name>" control; null when the deck shows no card. */
export async function cardTitleOf(page: Page): Promise<string | null> {
  const more = page.getByRole("button", { name: /^Mehr: / }).first();
  if (!(await more.isVisible().catch(() => false))) return null;
  const label = await more.evaluate((el) => el.getAttribute("aria-label") ?? el.textContent ?? "");
  const title = label.trim().replace(/^Mehr:\s*/, "");
  return title === "" ? null : title;
}

/** Sends the first card of the match deck ("Anfragen") and returns the time of the send (ms since the epoch). The request is
 * real once its undo window has closed, UNDO_MS later. */
export async function sendFirstCard(page: Page): Promise<number> {
  await page
    .getByRole("button", { name: /^Anfragen/ })
    .first()
    .click({ timeout: SHORT_MS });
  const sentAt = Date.now();
  // The request is written once the undo button of the top bar shows (US-TAU-02).
  await page.getByRole("button", { name: "Anfrage zurücknehmen" }).waitFor({ timeout: SHORT_MS });
  return sentAt;
}

/** Whether the requests part lists a row of `title`. Without a wait it looks once; with `waitMs` it reloads each second until
 * the time is up. */
export async function listed(
  page: Page,
  base: string,
  title: string,
  waitMs: number,
): Promise<boolean> {
  const until = Date.now() + waitMs;
  for (;;) {
    await page.goto(`${base}${REQUESTS_PATH}`);
    await settle(page);
    const found = (await page.getByRole("link").filter({ hasText: title }).count()) > 0;
    if (found || Date.now() >= until) return found;
    await page.waitForTimeout(1_000);
  }
}

/** Opens the page of the request `title` from the requests part; false when no row shows it. */
export async function openRequest(page: Page, base: string, title: string): Promise<boolean> {
  await page.goto(`${base}${REQUESTS_PATH}`);
  await settle(page);
  const row = page.getByRole("link").filter({ hasText: title }).first();
  if (!(await row.isVisible({ timeout: LONG_MS }).catch(() => false))) return false;
  await row.click({ timeout: SHORT_MS });
  await page.waitForURL(/\/friends\/exchange\/requests\//, { timeout: SHORT_MS });
  await settle(page);
  return true;
}

/** Takes the request `title` back on the requester's request page; true when the page says it is withdrawn. */
export async function withdrawRequest(page: Page, base: string, title: string): Promise<boolean> {
  if (!(await openRequest(page, base, title))) return false;
  const button = page.getByRole("button", {
    name: `Anfrage zurückziehen: ${title}`,
    exact: true,
  });
  if (!(await button.isVisible({ timeout: SHORT_MS }).catch(() => false))) return false;
  await button.click({ timeout: SHORT_MS });
  return page
    .getByText(/Deine Anfrage ist zurückgezogen/)
    .first()
    .waitFor({ timeout: LONG_MS })
    .then(
      () => true,
      () => false,
    );
}

/** Today's date on the local calendar as the app shows it (dd.mm.yyyy). */
export function todayShown(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
