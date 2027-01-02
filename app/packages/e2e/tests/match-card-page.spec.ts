import type { Page } from "@playwright/test";
import { expect, signIn, test } from "../support/fixtures";
import { addressOf, expectAddress } from "../support/species-page";

// US-TAU-01 · US-TAU-02 · US-QS-32 (#2931, SG-NAV-04, SG-NAV-05, SG-NAV-09): "Mehr" on a match card pushes the page of the card at
// /friends/match/card/<offer id>, as the collector card has done since #2926. The chevron "Zurück zu Passende Angebote" and
// the system Back both return to the SAME card of the deck, the focus stands on "Mehr: <name>" again, and the undo of the
// request before survives the visit (issue 3316). Real browser, real history entries. The deck of the API is a fixture of the
// route `/exchange/match` and its writes are recorded; every other read and write goes to the real API. A new account has no friend,
// so the function "swapping" is opened in the answer of `/onboarding/unlocks` (the rest of that answer is the real one).

const API = `http://localhost:${process.env["E2E_API_PORT"] ?? "3000"}`;
const WEB = `http://localhost:${process.env["E2E_WEB_PORT"] ?? "5173"}`;
const HEADERS = { "access-control-allow-origin": WEB };
const DECK_PATH = "/friends/match";
const BACK = "Zurück zu Passende Angebote";

const card = (n: number) => ({
  ownerName: `Ben${n}`,
  offerId: `o${n}`,
  specimenId: `s${n}`,
  type: "cutting",
  mode: "swap",
  wish: "Ein Ableger",
  note: "Gut bewurzelt",
  offeredAt: "2026-10-08T10:00:00.000Z",
  photosShared: false,
  specimenName: "Ableger",
  speciesLatin: `Aloe vera ${n}`,
  speciesGerman: `Echte Aloe ${n}`,
  health: { treatmentOpen: false, lastTreated: null },
  phase: "dormancy",
  lack: true,
  onWishlist: true,
  requested: false,
  reasons: [{ kind: "wishlist", species: `Aloe vera ${n}`, reasoning: null }],
  imageUrl: null,
  imageSourceUrl: null,
});

/** Opens "swapping" in the unlock states: the real answer, with the one function changed. */
async function openSwapping(page: Page): Promise<void> {
  await page.route(
    (url) => url.origin === API && url.pathname === "/onboarding/unlocks",
    async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      try {
        const response = await route.fetch();
        const body = (await response.json()) as { functions: { id: string }[] };
        return await route.fulfill({
          response,
          json: {
            ...body,
            functions: body.functions.map((fn) =>
              fn.id === "swapping"
                ? { ...fn, state: "open", reasons: [], ways: [], mayUnlockNow: false }
                : fn,
            ),
          },
        });
      } catch {
        // The app aborted this read (the sign-in redirect or a new page left it): nobody waits for the answer, and the
        // next read of the unlock states goes through this handler again.
        return undefined;
      }
    },
  );
}

/** The deck of two offers and the writes of the keeper; returns the writes it saw ("POST o1", "DELETE o1"). */
async function fixtureDeck(page: Page): Promise<string[]> {
  const writes: string[] = [];
  await page.route(
    (url) => url.origin === API && url.pathname.startsWith("/exchange/match"),
    (route) => {
      const request = route.request();
      const method = request.method();
      const path = new URL(request.url()).pathname;
      if (method === "OPTIONS") return route.continue();
      if (method === "GET" && path === "/exchange/match")
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: HEADERS,
          body: JSON.stringify({ cards: [card(1), card(2)], entries: [], empty: null }),
        });
      if (path.endsWith("/answer") || path.endsWith("/yes")) {
        writes.push(`${method} ${path.split("/")[3]}`);
        const asked = { outcome: "requested", swapId: "swap-1", visibleFrom: null };
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: HEADERS,
          body: JSON.stringify(
            method === "DELETE"
              ? { undone: true }
              : path.endsWith("/yes")
                ? asked
                : { answeredOn: "2026-12-19" },
          ),
        });
      }
      return route.continue();
    },
  );
  return writes;
}

/** The deck at its second card: "Ablehnen" or "Anfragen" on the first one. */
async function openSecondCard(page: Page, answer = /^Ablehnen:/): Promise<void> {
  await page.goto(DECK_PATH);
  await expect(page.getByRole("article")).toContainText("Echte Aloe 1");
  await page.getByRole("button", { name: answer }).click();
  await expect(page.getByRole("article")).toContainText("Echte Aloe 2");
  await expect(page.getByText("Karte 2 von 2")).toBeVisible();
}

/** The deck shows the same card again, and the focus stands on its "Mehr" (SG-NAV-05). */
async function expectBackOnCard(page: Page, name: string): Promise<void> {
  await expectAddress(page, DECK_PATH);
  await expect(page.getByRole("article")).toContainText(name);
  await expect(page.getByText("Karte 2 von 2")).toBeVisible();
  await expect(page.getByRole("button", { name: `Mehr: ${name}` })).toBeFocused();
}

test.describe("US-TAU-01 · US-QS-32 'Mehr' on a match card is a page of its own, Back returns to the same card", () => {
  test("US-QS-32 · SG-NAV-05 'Mehr' pushes /friends/match/card/<offer id> (no sheet); the chevron and history.back() return to the same card with the focus on 'Mehr'", async ({
    page,
    account,
  }) => {
    test.setTimeout(90_000);
    await openSwapping(page);
    await fixtureDeck(page);
    await signIn(page, account);
    await openSecondCard(page);

    // The page: the card's name is its one h1, the way back is named after the deck, and there is no dialog and no ?sheet=.
    await page.getByRole("button", { name: "Mehr: Echte Aloe 2" }).click();
    await expectAddress(page, `${DECK_PATH}/card/o2`);
    await expect(page.getByRole("heading", { level: 1, name: "Echte Aloe 2" })).toBeVisible();
    await expect(page.getByRole("button", { name: BACK })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(addressOf(page)).not.toContain("sheet=");

    // System Back: the same card (the second one), not the first, and the focus on "Mehr".
    await page.goBack();
    await expectBackOnCard(page, "Echte Aloe 2");

    // The chevron goes one entry back, to the same place.
    await page.getByRole("button", { name: "Mehr: Echte Aloe 2" }).click();
    await expectAddress(page, `${DECK_PATH}/card/o2`);
    await page.getByRole("button", { name: BACK }).click();
    await expectBackOnCard(page, "Echte Aloe 2");
  });

  test("US-TAU-02 the undo of the request before still works after a visit to the page of the next card", async ({
    page,
    account,
  }) => {
    test.setTimeout(90_000);
    await openSwapping(page);
    const writes = await fixtureDeck(page);
    await signIn(page, account);
    await openSecondCard(page, /^Anfragen:/);

    await page.getByRole("button", { name: "Mehr: Echte Aloe 2" }).click();
    await expectAddress(page, `${DECK_PATH}/card/o2`);
    await page.getByRole("button", { name: BACK }).click();
    await expectBackOnCard(page, "Echte Aloe 2");

    // The 8 s of the undo run on while the page shows (the deck stays mounted under it): the request is taken back.
    await page.getByRole("button", { name: "Anfrage zurücknehmen" }).click();
    await expect(page.getByRole("article")).toContainText("Echte Aloe 1");
    expect(writes).toEqual(["POST o1", "DELETE o1"]);
  });

  test("US-QS-32 · SG-NAV-09 · P-10 a direct link to a card that is not in the deck shows an empty state with the way back, and the way back shows the deck", async ({
    page,
    account,
  }) => {
    test.setTimeout(90_000);
    await openSwapping(page);
    await fixtureDeck(page);
    await signIn(page, account);

    await page.goto(`${DECK_PATH}/card/gibt-es-nicht`);
    await expect(page.getByText("Diesen Eintrag gibt es nicht mehr.")).toBeVisible();
    await page.getByRole("link", { name: BACK }).click();
    await expectAddress(page, DECK_PATH);
    await expect(page.getByRole("article")).toContainText("Echte Aloe 1");
  });
});
