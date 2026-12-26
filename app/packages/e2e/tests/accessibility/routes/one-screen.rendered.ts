import { expect, test, type Page } from "@playwright/test";
import { judgeNavigation } from "../../../support/display/navigation/judge";
import { pageFacts } from "../../../support/display/navigation/facts/facts.page";
import { settleRendered } from "../../../support/display/navigation/facts/facts.wait";
import { checkExpect } from "../../../support/display/one-screen/fit.expect";
import type { Screen } from "../../../support/display/one-screen/register";
import { moves, subject } from "./one-screen.navigation.facts";

// Self-test of the bounded waits before a page is read (US-QS-15, US-QS-32, issue 3271): `settle` can return before the page has
// started its requests (`networkidle` is a one-time load state), so what comes late is waited for, and what never comes is judged
// with the same message as before. Pages set in place, no server. Registered from one-screen-self-test.spec.ts.

/** When the late content appears: after the settle of an empty page would long have returned. */
const LATE_MS = 700;
const BOUND_MS = 8000;
const SHORT_MS = 300;

/** What a page shows later: HTML at the end of its body or in place of it, then `rows` more rows, one every 100 ms. */
interface Late {
  html: string;
  replace?: boolean;
  rows?: number;
}

/** A page that shows `first` at once and, after LATE_MS, `late`. The values travel as arguments, never as code. */
async function lately(page: Page, first: string, late: Late): Promise<void> {
  await page.setContent(first);
  await page.evaluate(
    ({ wait, html, replace, rows }) => {
      setTimeout(() => {
        if (replace) document.body.innerHTML = html;
        else document.body.insertAdjacentHTML("beforeend", html);
        let added = 0;
        const id = setInterval(() => {
          if (added++ >= rows) return clearInterval(id);
          document.body.insertAdjacentHTML("beforeend", "<i>row</i>");
        }, 100);
      }, wait);
    },
    { wait: LATE_MS, html: late.html, replace: late.replace ?? false, rows: late.rows ?? 0 },
  );
}

const entry = (expected: NonNullable<Screen["expect"]>): Screen => ({
  id: "wishlist-one",
  account: "test2",
  path: "/",
  kind: "list",
  state: "one",
  tab: "collection",
  parent: null,
  expect: expected,
});
const WISH = entry({ text: "1 offener Wunsch" });
const NO_CARD = entry({ css: "article", absent: true });

const CHEVRON =
  '<div data-page-header><a href="/friends" aria-label="Zurück zu Freunde">‹</a></div>';
const BAR = '<nav data-bottom-bar><a href="/friends" aria-current="page">Freunde</a></nav>';
const EXPECTED = { bar: true, chevron: true };

function preconditionTests(): void {
  test("US-QS-15 issue 3271 a precondition that comes late passes, and the page is settled again", async ({
    page,
  }) => {
    // The rows follow the first one, one every 100 ms: after the wait the settle lets them all arrive before the measure.
    await lately(page, "<h1>Wunschliste</h1>", { html: "<p>1 offener Wunsch</p>", rows: 5 });
    await checkExpect(page, WISH, BOUND_MS);
    expect(await page.locator("i").count()).toBe(5);
  });

  test("US-QS-15 issue 3271 a precondition that never comes is the same seed gap, after the bound", async ({
    page,
  }) => {
    await page.setContent("<h1>Wunschliste</h1><ul><li>eins</li></ul>");
    await expect(checkExpect(page, WISH, SHORT_MS)).rejects.toThrow(
      'seed gap: wishlist-one: the text "1 offener Wunsch" is missing (0 of 1 shown; the state is not in the seed)',
    );
    await expect(checkExpect(page, entry({ css: "li", count: 2 }), SHORT_MS)).rejects.toThrow(
      "seed gap: wishlist-one: the selector li is missing (1 of 2 shown; the state is not in the seed)",
    );
  });

  test("US-QS-15 issue 3271 an absence is not judged on a page that is not rendered yet", async ({
    page,
  }) => {
    const loading = "<h1 data-route-fallback>Lädt</h1>";
    await lately(page, loading, { html: "<h1>Match</h1><article>x</article>", replace: true });
    await expect(checkExpect(page, NO_CARD, BOUND_MS)).rejects.toThrow(
      "seed gap: wishlist-one: the selector article is shown, but the state needs it absent",
    );
    await lately(page, loading, { html: "<h1>Match</h1><p>Leer</p>", replace: true });
    await checkExpect(page, NO_CARD, BOUND_MS);
    expect(await page.locator("p").count()).toBe(1);
  });

  test("US-QS-15 issue 3271 an absence on a page that never shows a heading is a seed gap", async ({
    page,
  }) => {
    await page.setContent("<h1 data-route-fallback>Lädt</h1>");
    await expect(checkExpect(page, NO_CARD, SHORT_MS)).rejects.toThrow(
      "seed gap: wishlist-one: the page shows no heading, so the absence of the selector article cannot be judged",
    );
  });
}

function factsTests(): void {
  test("US-QS-32 issue 3271 a heading, bar and chevron that come late are in the facts", async ({
    page,
  }) => {
    await lately(page, "<h1 data-route-fallback>Lädt</h1>", {
      html: `${CHEVRON}<h1>Börse</h1>${BAR}`,
    });
    await settleRendered(page, EXPECTED, BOUND_MS);
    const facts = await pageFacts(page);
    expect(facts.heading).toBe("Börse");
    expect(facts.slots.map((s) => s.name)).toEqual(["Freunde"]);
    expect(facts.back?.label).toBe("Zurück zu Freunde");
  });

  test("US-QS-32 issue 3271 a page without bar and chevron is read after the bound, and the judge still names both", async ({
    page,
  }) => {
    await page.setContent("<h1>Tauschbörse</h1><main><p>Text</p></main>");
    await settleRendered(page, EXPECTED, SHORT_MS);
    const facts = await pageFacts(page);
    const found = judgeNavigation(subject(), {
      page: facts,
      moves: moves({ label: facts.back?.label ?? null }),
    }).map((f) => f.message);
    expect(found).toEqual([
      'the bottom bar is not shown, "Freunde" should be selected (SG-NAV-01)',
      "a page below /friends shows no back chevron (SG-HEAD-04)",
    ]);
  });

  test("US-QS-32 issue 3271 a sheet, an open dialog or a screen without parent is not waited for", async ({
    page,
  }) => {
    // A wait for the chevron would run into the time limit of this test.
    test.setTimeout(20_000);
    await page.setContent(`<h1>Heute</h1>${BAR}`);
    await settleRendered(page, { bar: true, chevron: false }, 60_000);
    await page.setContent(`<h1>Heute</h1>${BAR}<div role="dialog">Plan</div>`);
    await settleRendered(page, EXPECTED, 60_000);
    await page.route("http://app.test/**", (route) =>
      route.fulfill({ contentType: "text/html", body: `<h1>Heute</h1>${BAR}` }),
    );
    await page.goto("http://app.test/today?sheet=plan");
    await settleRendered(page, EXPECTED, 60_000);
  });
}

test.describe("US-QS-15 US-QS-32 self-test: what comes late is waited for (issue 3271)", () => {
  preconditionTests();
  factsTests();
});
