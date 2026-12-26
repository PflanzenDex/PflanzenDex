import type { Locator, Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { type Box, type Check, boolCheck, heightCheck, stillCheck } from "../../check";
import { aboveCheck, apartCheck, inViewCheck } from "../../check.placement";
import { boxesOf, pageHeightOf, shownWithin, windowOf } from "../../check.page";
import { defineFlow } from "../../flow";
import { answerYes } from "./match";

// q-220 / issue 3002 (issue 3008): on the match deck of a 360 x 640 window, a Yes ("Anfragen") shows "Angefragt · Rückgängig" in the
// result line of the card: the line and the page height do not move. A refused "Rückgängig" shows its error (role alert) in the
// window, above the decision row, and it covers none of the three decision buttons (US-TAU-02, P-10, issue 3017); the result line
// takes no room then (it lies over the card since issue 3100), so nothing is measured against it. The Yes and the undo are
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

/** A refused "Rückgängig": its error is in the window, above the decision row and over none of the three buttons. */
async function refusalChecks(page: Page, alert: Locator, accept: Locator): Promise<Check[]> {
  const boxes = await boxesOf({
    alert,
    row: page.locator("[data-decision-row]"),
    Anfragen: accept,
    Ablehnen: page.getByRole("button", { name: /^Ablehnen/ }),
    Später: page.getByRole("button", { name: /^Später/ }),
  });
  return [
    aboveCheck("undo: the error stands above the decision row", boxes.alert, boxes.row),
    ...["Anfragen", "Ablehnen", "Später"].map((name) =>
      apartCheck(`undo: the error does not cover "${name}"`, boxes.alert, boxes[name]),
    ),
    inViewCheck("undo: the error is in the window", boxes.alert, await windowOf(page)),
  ];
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
    // The refusal: the undo window has closed on the server, so "Rückgängig" fails and the error stands above the pinned row.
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
    if (refused) for (const c of await refusalChecks(page, alert, decide)) check(c);
    await shot("undo-refused");
  },
});
