import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck, liveCheck, stillCheck, toastCheck } from "../../check";
import { boxesOf, focusOf, liveTextsOf, toastCountOf } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";

// SG-FEED-04, SG-BASE-01 (issue 2464), US-SOZ-02 SR-7, SR-9, SR-12 (issue 2876): a sent friend request closes the layer, gives
// the focus back to the control that opened it, says the result once and shows "Gesendet · Rückgängig" in the row "Anfragen".
// The layer opens from its control, as a keeper opens it: opened by URL it has no opener to give the focus back to. The code
// comes from another demo account that makes an invitation in its own browser context (the code is shown once). Only the
// accounts with the friends feature can invite (test5 and test6 have it locked), so the senders are test3 and test.
// The cells share the demo accounts and the redeem limit of the signed-in account (5 per minute, REDEEM_LIMIT): one cell at a
// time sends and takes its request back with "Rückgängig" (a lock directory in the temp folder), and a send refused as too
// many attempts waits and tries again with the same code (a refused code is not used).

const SENDERS = ["test3", "test"] as const;
const SHORT_MS = 10_000;
const TRIES = 4;
const WAIT_MS = 20_000;
const OPENER = "Freund hinzufügen";
const LIMITED = "Zu viele Versuche";
const LOCK = join(tmpdir(), "pflanzendex-device-check-friend-request.lock");
/** A lock older than this belongs to a cell that died; it is taken over. */
const LOCK_STALE_MS = 90_000;
const LOCK_POLL_MS = 500;

/** Runs `work` while no other cell sends a request: the cells of one run share the demo accounts. */
async function oneAtATime<T>(page: Page, work: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- LOCK is a fixed name in the temp folder
      await mkdir(LOCK);
      break;
    } catch {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- LOCK is a fixed name in the temp folder
      const since = await stat(LOCK).then(
        (s) => Date.now() - s.mtimeMs,
        () => 0,
      );
      if (since > LOCK_STALE_MS) await rm(LOCK, { recursive: true, force: true });
      else await page.waitForTimeout(LOCK_POLL_MS);
    }
  }
  try {
    return await work();
  } finally {
    await rm(LOCK, { recursive: true, force: true });
  }
}

/** An invitation code of another demo account, made in its own context; null when the account cannot make one. */
async function inviteCodeOf(ctx: FlowContext, account: string): Promise<string | null> {
  const state = await ctx.signedIn(account);
  if (!state) return null;
  const other = await ctx.browser.newContext({ locale: "de-DE", storageState: state });
  try {
    const page: Page = await other.newPage();
    await page.goto(`${ctx.base}/friends?sheet=add`);
    await page.getByRole("button", { name: "Link erstellen" }).click({ timeout: SHORT_MS });
    const code = page.getByLabel("Dein Freundescode");
    await code.waitFor({ timeout: SHORT_MS });
    return (await code.textContent())?.trim() ?? null;
  } catch {
    return null;
  } finally {
    await other.close();
  }
}

/** Opens the layer from its control and sends one request with `code`: "sent", "limited" (too many attempts in a minute) or
 * "refused" (any other refusal). */
async function sendOnce(ctx: FlowContext, code: string): Promise<"sent" | "limited" | "refused"> {
  const { page } = ctx;
  await page.goto(`${ctx.base}/friends`);
  await page.getByRole("button", { name: OPENER, exact: true }).click({ timeout: SHORT_MS });
  await page.getByRole("tab", { name: "Code eingeben", exact: true }).click({ timeout: SHORT_MS });
  await page.getByLabel("Freundescode").fill(code);
  await page.getByRole("button", { name: "Anfrage senden" }).click({ timeout: SHORT_MS });
  const undo = page.getByRole("button", { name: /^Rückgängig: Anfrage an / });
  const limited = page.getByText(LIMITED).first();
  await undo
    .or(limited)
    .first()
    .waitFor({ timeout: SHORT_MS })
    .catch(() => undefined);
  if (await undo.isVisible().catch(() => false)) return "sent";
  return (await limited.isVisible().catch(() => false)) ? "limited" : "refused";
}

/** Sends one request with `code` and records the checks of the result. Returns whether it was sent. */
async function sendWith(ctx: FlowContext, code: string): Promise<boolean> {
  const { page } = ctx;
  let result: "sent" | "limited" | "refused" = "limited";
  for (let i = 0; i < TRIES && result === "limited"; i++) {
    if (i > 0) await page.waitForTimeout(WAIT_MS);
    result = await sendOnce(ctx, code);
  }
  if (result !== "sent") return false;
  const opener = page.getByRole("button", { name: OPENER, exact: true });
  const undo = page.getByRole("button", { name: /^Rückgängig: Anfrage an / });
  await page
    .getByRole("dialog")
    .waitFor({ state: "hidden", timeout: SHORT_MS })
    .catch(() => undefined);
  await settle(page);
  try {
    const closed = !(await page
      .getByRole("dialog")
      .isVisible()
      .catch(() => false));
    ctx.check(
      boolCheck(
        "request: the layer closes after the send (SR-7)",
        closed,
        closed ? "closed" : "open",
      ),
    );
    ctx.check(focusCheck(await focusOf(page)));
    const onOpener = await opener
      .evaluate((el) => el === document.activeElement)
      .catch(() => false);
    ctx.check(
      boolCheck(
        "request: the focus is back on the control that opened the layer (SG-BASE-01)",
        onOpener,
        (await focusOf(page)) ?? "none",
      ),
    );
    ctx.check(toastCheck(await toastCountOf(page)));
    ctx.check(liveCheck(await liveTextsOf(page), "Anfrage gesendet"));
    ctx.check(
      boolCheck(
        "request: the row shows Gesendet · Rückgängig (SR-9)",
        await undo.isVisible(),
        "shown",
      ),
    );
    const before = await boxesOf({ opener });
    await settle(page);
    ctx.check(stillCheck(before, await boxesOf({ opener })));
  } finally {
    // Takes the request back, so the next cell can send it again (SR-9).
    await undo.click({ timeout: SHORT_MS }).catch(() => undefined);
    await page
      .getByText("1 gesendet")
      .waitFor({ state: "hidden", timeout: SHORT_MS })
      .catch(() => undefined);
  }
  return true;
}

export default defineFlow({
  name: "friend-request",
  title:
    "A sent friend request keeps the focus and says the result (SG-FEED-04, SG-BASE-01, issue 2464)",
  screen: "friends-sheet-add",
  async run(ctx) {
    for (const sender of SENDERS) {
      const code = await inviteCodeOf(ctx, sender);
      if (code && (await oneAtATime(ctx.page, () => sendWith(ctx, code)))) return;
    }
    ctx.check(
      boolCheck(
        "request: a demo account sent the request",
        false,
        `none of ${SENDERS.join(", ")} sent one`,
      ),
    );
  },
});
