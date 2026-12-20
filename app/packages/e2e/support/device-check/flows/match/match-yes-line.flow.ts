import { settle } from "../../../display/one-screen/fit";
import { type Box, boolCheck, heightCheck, stillCheck } from "../../check";
import { aboveCheck, apartCheck, inViewCheck } from "../../check.placement";
import { boxesOf, pageHeightOf, shownWithin, windowOf } from "../../check.page";
import { defineFlow } from "../../flow";
import { answerYes } from "./match";

// q-220 / issue 3002 (issue 3008): on the match deck of a 360 x 640 window, a Yes ("Anfragen") shows "Angefragt · Rückgängig" in the
// line that is reserved under the card: the line and the page height do not move. A refused "Rückgängig" shows its error above the
// line and the decision buttons (role alert), and the decision row never covers it (P-10, issue 3017). The Yes and the undo are
// answered in the browser (answerYes), so no swap request is stored.

const SHORT_MS = 10_000;
const LINE_MS = 5_000;

/** True when `inner` lies inside `outer` (a pixel of tolerance on each side). */
function within(inner: Box | null, outer: Box | null): boolean {
  if (!inner || !outer) return false;
  const tol = 1;
  return (
    inner.x >= outer.x - tol &&
    inner.y >= outer.y - tol &&
    inner.x + inner.width <= outer.x + outer.width + tol &&
    inner.y + inner.height <= outer.y + outer.height + tol
  );
}

export default defineFlow({
  name: "match-yes-line",
  title:
    'Anfragen auf der Kartenseite: "Angefragt · Rückgängig" in der reservierten Zeile, nichts rückt; ein Rückgängig-Fehler steht oben (q-220)',
  screen: "friends-match-card",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    const decide = page.getByRole("button", { name: /^Anfragen/ }).first();
    const line = page.locator("[data-result-line]").first();
    await settle(page);
    const answers = await answerYes(page);
    const lineBefore = await boxesOf({ line });
    const heightBefore = await pageHeightOf(page);
    await decide.click({ timeout: SHORT_MS });
    const undo = line.getByRole("button", { name: "Rückgängig", exact: true });
    const requested = line.getByText("Angefragt", { exact: true });
    const shown = (await shownWithin(requested, LINE_MS)) && (await shownWithin(undo, LINE_MS));
    check(
      boolCheck(
        'request: the line says "Angefragt" and offers "Rückgängig" after Anfragen',
        shown,
        shown ? "shown" : "not shown",
      ),
    );
    const lineAfter = await boxesOf({ line });
    check(stillCheck(lineBefore, lineAfter));
    check(heightCheck(heightBefore, await pageHeightOf(page)));
    const undoBox = (await boxesOf({ undo })).undo ?? null;
    check(
      boolCheck(
        "request: Rückgängig stands inside the reserved line",
        within(undoBox, lineAfter.line ?? null),
        undoBox ? `${Math.round(undoBox.y)} px` : "not shown",
      ),
    );
    check(inViewCheck("request: Rückgängig is in the window", undoBox, await windowOf(page)));
    await shot("requested");
    // The refusal: the undo window has closed on the server, so "Rückgängig" fails and the error stands in the pinned row.
    answers.refuseUndo = true;
    await undo.click({ timeout: SHORT_MS });
    const alert = page.getByRole("alert").first();
    const refused = await shownWithin(alert, SHORT_MS);
    check(
      boolCheck(
        "undo: a refused Rückgängig shows its error (role alert, P-10)",
        refused,
        refused ? "shown" : "no error shown",
      ),
    );
    if (refused) {
      const boxes = await boxesOf({
        alert,
        line,
        decline: page.getByRole("button", { name: /^Ablehnen/ }).first(),
      });
      check(aboveCheck("undo: the error stands above the decision line", boxes.alert, boxes.line));
      check(
        apartCheck("undo: the decision buttons do not cover the error", boxes.alert, boxes.decline),
      );
      check(inViewCheck("undo: the error is in the window", boxes.alert, await windowOf(page)));
    }
    await shot("undo-refused");
  },
});
