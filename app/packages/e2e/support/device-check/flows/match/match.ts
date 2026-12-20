import type { Page } from "@playwright/test";

// US-TAU-02, US-TAU-03 (issue 3008): the Yes of a match card and its undo are answered in the browser, so a flow stores no swap
// request. The demo data keeps the open request of the seed, and the match flows must not add one. The answers have the shape of the
// API: `MatchYesResult` for the Yes, and the error envelope `{ error: { code, text } }` for a refused undo.

const YES = "**/exchange/match/*/yes";

/** The answers of one flow: `refuseUndo` makes "Rückgängig" fail the way the server does after its undo window (8 s). */
export interface YesAnswers {
  refuseUndo: boolean;
}

/** Answers the Yes of a card and its undo in the browser; nothing reaches the API. Returns the switch the flow turns. */
export async function answerYes(page: Page): Promise<YesAnswers> {
  const answers: YesAnswers = { refuseUndo: false };
  await page.route(YES, (route) => {
    const request = route.request();
    const headers = {
      "access-control-allow-origin": request.headers()["origin"] ?? "*",
      "access-control-allow-headers": "authorization, content-type, idempotency-key",
      "access-control-allow-methods": "POST, DELETE",
    };
    const json = (status: number, body: unknown) =>
      route.fulfill({
        status,
        headers,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    switch (request.method()) {
      case "OPTIONS":
        return route.fulfill({ status: 204, headers });
      case "POST":
        return json(200, { outcome: "requested", swapId: null, visibleFrom: null });
      case "DELETE":
        return answers.refuseUndo
          ? json(409, {
              error: { code: "swap.undo_window_closed", text: "The undo window has closed." },
            })
          : json(200, {});
      default:
        return route.fallback();
    }
  });
  return answers;
}
