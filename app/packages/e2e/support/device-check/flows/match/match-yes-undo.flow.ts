import { settle } from "../../../display/one-screen/fit";
import { boolCheck, heightCheck } from "../../check";
import { inViewCheck } from "../../check.placement";
import { boxesOf, pageHeightOf, shownWithin, windowOf } from "../../check.page";
import { defineFlow } from "../../flow";
import { answerYes } from "./match";

// US-TAU-02, US-SOZ-13 (issue 3316): on the match deck of a 360 x 640 window, a Yes ("Anfragen") puts the small undo button
// "Anfrage zurücknehmen" into the top bar for the 8 s until the friend can see the request. No line lies over the cards and the
// page does not grow. A refused undo shows its error on a refusal card (role alert, P-10). The Yes and the undo are answered in
// the browser (answerYes), so no swap request is stored.

const SHORT_MS = 10_000;
const LINE_MS = 5_000;
const TARGET_PX = 44;

export default defineFlow({
  name: "match-yes-undo",
  title:
    'Anfragen auf der Kartenseite: "Anfrage zurücknehmen" steht in der oberen Leiste, die Seite wächst nicht; eine abgelehnte Rücknahme steht auf einer Karte',
  screen: "friends-match-card",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    const decide = page.getByRole("button", { name: /^Anfragen/ }).first();
    const undo = page.getByRole("button", { name: "Anfrage zurücknehmen" });
    await settle(page);
    const answers = await answerYes(page);
    const heightBefore = await pageHeightOf(page);
    await decide.click({ timeout: SHORT_MS });
    const shown = await shownWithin(undo, LINE_MS);
    check(
      boolCheck(
        'request: "Anfrage zurücknehmen" shows after Anfragen',
        shown,
        shown ? "shown" : "not shown",
      ),
    );
    if (!shown) return;
    const box = (await boxesOf({ undo })).undo ?? null;
    check(
      boolCheck(
        "request: the undo button is a 44 px target",
        box !== null && box.width >= TARGET_PX && box.height >= TARGET_PX,
        box ? `${Math.round(box.width)} x ${Math.round(box.height)} px` : "no box",
      ),
    );
    check(inViewCheck("request: the undo button is in the window", box, await windowOf(page)));
    check(heightCheck(heightBefore, await pageHeightOf(page)));
    await shot("requested");
    // The refusal: the undo window has closed on the server, so the take-back fails and its error lies on the card stack.
    answers.refuseUndo = true;
    await undo.click({ timeout: SHORT_MS });
    const alert = page.getByRole("alert").first();
    const refused = await shownWithin(alert, SHORT_MS);
    check(
      boolCheck(
        "undo: a refused undo shows its error (role alert, P-10)",
        refused,
        refused ? "shown" : "no error shown",
      ),
    );
    if (refused) check(heightCheck(heightBefore, await pageHeightOf(page)));
    await shot("undo-refused");
  },
});
