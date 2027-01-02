import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { focusOf, shownWithin } from "../../check.page";
import { defineFlow } from "../../flow";
import { answerYes } from "./match";

// q-221 / FX-37 (issue 3008), US-TAU-02 (issue 3316): after "Anfragen" on a match card the keyboard focus lands on the heading of
// what comes next (the next card or the end card), never on the page body; no result line lies over the cards. The Yes is answered
// in the browser (answerYes), so no swap request is stored. The measurement half of q-221 is the flow growth-line-after-measure
// (plant layer).

const SHORT_MS = 10_000;

export default defineFlow({
  name: "swap-request-focus",
  title: "Anfragen: der Fokus landet auf der Überschrift der nächsten Karte (q-221, FX-37)",
  screen: "friends-match-card",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    await settle(page);
    await answerYes(page);
    await page
      .getByRole("button", { name: /^Anfragen/ })
      .first()
      .click({ timeout: SHORT_MS });
    const undo = page.getByRole("button", { name: "Anfrage zurücknehmen" });
    const shown = await shownWithin(undo, SHORT_MS);
    check(
      boolCheck(
        'request: "Anfrage zurücknehmen" shows after Anfragen',
        shown,
        shown ? "shown" : "not shown",
      ),
    );
    const focus = await focusOf(page);
    check(
      boolCheck(
        "focus: after Anfragen the focus lands on a heading",
        focus !== null && focus.startsWith("h2"),
        focus ?? "no focus",
      ),
    );
    await shot("request-focus");
  },
});
