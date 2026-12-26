import type { BrowserContext, Page } from "@playwright/test";
import { HEADING_ONLY, settleRendered } from "../navigation/facts/facts.wait";
import { settleWhenShown } from "./fit.settle";
import type { Expect, Screen } from "./register";

// The precondition of a register entry and its failing request (US-QS-15, QG-U8; issue 2431). A state is only measured when its
// seed data is there: the precondition is checked first, and a miss is a seed gap, named as such and never baselined (#2350,
// #2427). The error state refuses the GET of one path, so the list shows its failure and its retry.

const named = (e: Expect) =>
  e.text !== undefined ? `the text "${e.text}"` : `the selector ${e.css}`;

/** How many matches of the precondition are rendered (a text or a selector) on the open page. */
function shownOf(page: Page, e: Expect): Promise<number> {
  const locator = e.text !== undefined ? page.getByText(e.text) : page.locator(e.css ?? "");
  return locator.evaluateAll((els) => els.filter((el) => el.getClientRects().length > 0).length);
}

// A precondition that has not come by then is a seed gap: a cold page on a slow runner asks for its data seconds after the settle.
const EXPECT_WAIT_MS = 10_000;

/**
 * Throws "seed gap: <screen>: …" when the precondition of the screen is not on the page (issue 2431), after at most `timeout`
 * (issue 3271). Nothing when it has none. An absence is judged only on a rendered page: an empty page shows nothing either, so
 * a page that shows no heading by then is a seed gap too.
 */
export async function checkExpect(
  page: Page,
  screen: Screen,
  timeout: number = EXPECT_WAIT_MS,
): Promise<void> {
  const e = screen.expect;
  if (!e) return;
  if (e.absent) {
    if (!(await settleRendered(page, HEADING_ONLY, timeout)))
      throw new Error(
        `seed gap: ${screen.id}: the page shows no heading, so the absence of ${named(e)} cannot be judged`,
      );
    if ((await shownOf(page, e)) > 0)
      throw new Error(
        `seed gap: ${screen.id}: ${named(e)} is shown, but the state needs it absent (the empty state is not in the seed)`,
      );
    return;
  }
  const needed = e.count ?? 1;
  let shown = 0;
  const enough = async () => (shown = await shownOf(page, e)) >= needed;
  await settleWhenShown(page, enough, timeout);
  if (shown < needed)
    throw new Error(
      `seed gap: ${screen.id}: ${named(e)} is missing (${shown} of ${needed} shown; the state is not in the seed)`,
    );
}

/** Refuses the GET of the screen's `fail` path on the API, so the page shows its error state (issue 2431). Other requests pass. */
export async function applyFail(
  context: BrowserContext,
  screen: Screen,
  api: string,
): Promise<void> {
  if (!screen.fail) return;
  const origin = new URL(api).origin;
  const path = screen.fail;
  // Registered after the API route of the spec, so it is checked first (the last route that matches wins).
  await context.route(
    (url) => url.origin === origin && url.pathname === path,
    (route) => (route.request().method() === "GET" ? route.abort() : route.continue()),
  );
}

/** The API path of a request matches the pattern of a reply: the same segments, `*` for any one segment. */
const matchesPath = (pattern: string, path: string): boolean => {
  const want = pattern.split("/");
  const have = path.split("/");
  return want.length === have.length && want.every((s, i) => s === "*" || s === have[i]);
};

/**
 * Answers the one write of the screen's `reply` itself (issue 2622): the gate aborts every write, so a state that only a refused
 * write shows could not be reached by its click. The request gets the status and body of the reply, with the headers that the
 * browser needs for a request to another origin, and never reaches the API. Other requests pass to the routes before it.
 */
export async function applyReply(
  context: BrowserContext,
  screen: Screen,
  api: string,
): Promise<void> {
  const reply = screen.reply;
  if (!reply) return;
  const origin = new URL(api).origin;
  // Registered after the API route of the spec, so it is checked first (the last route that matches wins).
  await context.route(
    (url) => url.origin === origin && matchesPath(reply.path, url.pathname),
    (route) => {
      const request = route.request();
      const headers = {
        "access-control-allow-origin": request.headers()["origin"] ?? "*",
        "access-control-allow-headers": "authorization, content-type, idempotency-key",
        "access-control-allow-methods": reply.method,
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.method() !== reply.method) return route.fallback();
      return route.fulfill({
        status: reply.status,
        contentType: "application/json",
        headers,
        body: JSON.stringify(reply.body),
      });
    },
  );
}

/**
 * Presets the localStorage keys of the screen's `storage` before every document of the context loads (#2710, US-QS-27): the seen
 * list of the news, empty, makes Heute show its banner. The value is set on every load and replaces what the session holds: the
 * sign-in has opened "Heute" once already, and a first visit records every line as seen. A screen without `storage` registers
 * nothing.
 */
export async function applyStorage(context: BrowserContext, screen: Screen): Promise<void> {
  const entries = Object.entries(screen.storage ?? {});
  if (entries.length === 0) return;
  await context.addInitScript((pairs: [string, string][]) => {
    for (const [key, value] of pairs) window.localStorage.setItem(key, value);
  }, entries);
}

/**
 * Everything a screen needs answered in the browser, in one call (issues 2649, 2676): the refused GET of its `fail` path, the
 * reply to its one write and the storage it presets. The emulated cells and the real phone both call this, so a screen's refused write is answered there and
 * never reaches the API on either (a refused write on the phone would consume the shared demo state).
 */
export async function applyScreenWrites(
  context: BrowserContext,
  screen: Screen,
  api: string,
): Promise<void> {
  await applyFail(context, screen, api);
  await applyReply(context, screen, api);
  await applyStorage(context, screen);
}
