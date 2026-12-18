import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { pathReached, shownCheck, shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";

// DM-ONB-02, US-ONB-05, SG-NAV-05 (issue 2878, item 4): the lock line "Freunde" on "Weitere Funktionen" opens the lock page; its
// tap "Jetzt freischalten" lands on /friends, and the empty friends page carries the code hint. The unlock is permanent (no
// route revokes it), and the seed resets it once per run (resetDeviceCheckRows, test7 only). So the first cell of a run that
// finds the lock line taps it; every later cell finds the function open, and the address of the open function shows its
// opener "Freunde öffnen" (US-ONB-05), which leads on to /friends. Both paths end on /friends, and the check names the path.

const LINE = 'a[href="/unlock/friends"]';
const TAP = "Jetzt freischalten";
const OPENER = "Freunde öffnen";
const EMPTY = "Noch keine Freunde";
const HINT = "Freunde findest du über einen Code, den ihr austauscht.";
const SHORT_MS = 10_000;
const LONG_MS = 20_000;

// The cell found the lock line: it opens the lock page and taps Jetzt freischalten.
async function tapLock(ctx: FlowContext): Promise<void> {
  const { page } = ctx;
  await page.locator(LINE).first().click({ timeout: SHORT_MS });
  ctx.check(
    boolCheck(
      "unlock: the lock line opens the lock page /unlock/friends",
      await pathReached(page, "/unlock/friends", SHORT_MS),
      "the lock line was tapped",
    ),
  );
  await settle(page);
  ctx.check(
    await shownCheck(
      "unlock: the lock page offers Jetzt freischalten",
      page.getByRole("button", { name: TAP, exact: true }),
      SHORT_MS,
    ),
  );
  await ctx.shot("lock-page");
  await page.getByRole("button", { name: TAP, exact: true }).click({ timeout: SHORT_MS });
}

// An earlier cell of this run made the tap: the lock address now shows the open function and its opener.
async function openFunction(ctx: FlowContext): Promise<void> {
  const { page, base } = ctx;
  await page.goto(`${base}/unlock/friends`);
  await settle(page);
  ctx.check(
    await shownCheck(
      "unlock: an open Freunde address offers Freunde öffnen (US-ONB-05)",
      page.getByRole("link", { name: OPENER, exact: true }),
      SHORT_MS,
    ),
  );
  await ctx.shot("open-function");
  await page.getByRole("link", { name: OPENER, exact: true }).click({ timeout: SHORT_MS });
}

export default defineFlow({
  name: "friends-unlock-tap",
  title:
    "Freunde freischalten: die Zeile sperrt, der Tap landet auf Freunde, der leere Zustand nennt den Code",
  screen: "today-new-keeper",
  run: async (ctx) => {
    const { page, base } = ctx;
    await oneAtATime(page, "friends-unlock-tap", async () => {
      await page.goto(`${base}/today/locked`);
      await settle(page);
      const locked = await shownWithin(page.locator(LINE), SHORT_MS);
      if (locked) {
        await tapLock(ctx);
      } else {
        await openFunction(ctx);
      }
      ctx.check(
        boolCheck(
          "unlock: the lock address of Freunde lands on /friends (SG-NAV-05)",
          await pathReached(page, "/friends", LONG_MS),
          locked
            ? "tapped in this cell"
            : "already open: opened with Freunde öffnen in this cell (an earlier cell of this run made the tap)",
        ),
      );
      await settle(page);
      ctx.check(
        await shownCheck(
          "friends: the empty state says Noch keine Freunde",
          page.getByText(EMPTY, { exact: true }),
          SHORT_MS,
        ),
      );
      ctx.check(
        await shownCheck(
          "friends: the empty state carries the code hint",
          page.getByText(HINT, { exact: true }),
          SHORT_MS,
        ),
      );
      await ctx.shot("friends");
    });
  },
});
