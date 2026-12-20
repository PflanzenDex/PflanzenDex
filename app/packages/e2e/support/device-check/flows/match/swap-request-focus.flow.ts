import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { focusOf, shownWithin } from "../../check.page";
import { defineFlow } from "../../flow";
import { answerYes } from "./match";

// q-221 / FX-37 (issue 3008): after "Anfragen" on a match card the keyboard focus lands on the badge "Angefragt" of the result line,
// so a keyboard or screen-reader user finds the result where the request was made. The Yes is answered in the browser (answerYes),
// so no swap request is stored. The measurement half of q-221 is the flow growth-line-after-measure (plant layer).

const SHORT_MS = 10_000;

export default defineFlow({
  name: "swap-request-focus",
  title: 'Anfragen: der Fokus landet auf der Marke "Angefragt" (q-221, FX-37)',
  screen: "friends-match-card",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    await settle(page);
    await answerYes(page);
    await page
      .getByRole("button", { name: /^Anfragen/ })
      .first()
      .click({ timeout: SHORT_MS });
    const badge = page
      .locator("[data-result-line]")
      .first()
      .getByText("Angefragt", { exact: true });
    const shown = await shownWithin(badge, SHORT_MS);
    check(
      boolCheck(
        'request: the line says "Angefragt" after Anfragen',
        shown,
        shown ? "shown" : "not shown",
      ),
    );
    const focus = await focusOf(page);
    check(
      boolCheck(
        'focus: after Anfragen the focus lands on the "Angefragt" badge',
        focus !== null && focus.includes("Angefragt"),
        focus ?? "no focus",
      ),
    );
    await shot("request-focus");
  },
});
