import { settle } from "../../../display/one-screen/fit";
import { boolCheck, focusCheck } from "../../check";
import { addressOf, pathReached } from "../../check.page";
import { defineFlow } from "../../flow";

// q-250 (issue 3041): "Mehr: <name>" on a match card opens the card page, and the browser back returns to the deck with the
// focus on the same "Mehr: <name>" button, so a keyboard or screen-reader user keeps the place in the deck.

const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const PREFIX = "Mehr:";

export default defineFlow({
  name: "match-card-more-back",
  title: 'Karte "Mehr" und zurück: der Fokus bleibt auf "Mehr: <Name>" (q-250, issue 3041)',
  screen: "friends-match-card",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    await settle(page);

    await page
      .getByRole("button", { name: /^Mehr: / })
      .first()
      .click({ timeout: SHORT_MS });
    const opened = await page.waitForURL(/\/friends\/match\/card\//, { timeout: LONG_MS }).then(
      () => true,
      () => false,
    );
    check(boolCheck('more: "Mehr: <name>" opens the card page', opened, await addressOf(page)));
    if (!opened) return;

    await page.goBack({ timeout: SHORT_MS });
    const back = await pathReached(page, "/friends/match", LONG_MS);
    check(
      boolCheck("back: the browser back returns to /friends/match", back, await addressOf(page)),
    );
    await settle(page);

    // The button's visible text is "Mehr"; its name "Mehr: <name>" is in the aria-label, so the focus is read from that.
    const label = (): string | null => document.activeElement?.getAttribute("aria-label") ?? null;
    await page
      .waitForFunction(
        (prefix) => (document.activeElement?.getAttribute("aria-label") ?? "").startsWith(prefix),
        `${PREFIX} `,
        { timeout: SHORT_MS },
      )
      .catch(() => undefined);
    const focus = await page.evaluate(label);
    check(
      boolCheck(
        'focus: after back the focus is on "Mehr: <name>"',
        focus !== null && focus.startsWith(`${PREFIX} `),
        focus ?? "none",
      ),
    );
    check(focusCheck(focus));
    await shot("back");
  },
});
