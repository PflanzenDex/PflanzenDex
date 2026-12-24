import type { Locator, Page } from "@playwright/test";
import { boolCheck } from "../../check";
import { defineFlow } from "../../flow";
import { settle } from "../../../display/one-screen/fit";

// FX-10 (issue 3008, US-ENT-01, US-ENT-12, #2406): the stack of "Entdecken" keeps its cards. A keeper who leaves the tab and
// comes back finds the card he left on top. "Später" moves to the next card: it stores a postponement of the demo account, which
// makes no wish and shows in no view; the stack deals the species again later.

const SHORT_MS = 10_000;

/** The title of the card in front: the heading of the first card the page offers to the reader. */
const frontTitle = (page: Page): Locator =>
  page.getByRole("article").first().getByRole("heading", { level: 2 }).first();

export default defineFlow({
  name: "deck-reopens-at-last-card",
  title: "Entdecken: nach Verlassen und Rückkehr öffnet der Stapel bei der letzten Karte (FX-10)",
  screen: "discover-view-suggestions",
  run: async (ctx) => {
    const { page, check, shot } = ctx;
    const nav = page.getByRole("navigation", { name: "Navigation unten" });
    await settle(page);
    const first = ((await frontTitle(page).textContent()) ?? "").trim();
    await page
      .getByRole("button", { name: /^Später/ })
      .first()
      .click({ timeout: SHORT_MS });
    await frontTitle(page)
      .filter({ hasNotText: first })
      .waitFor({ state: "visible", timeout: SHORT_MS })
      .catch(() => undefined);
    const left = ((await frontTitle(page).textContent()) ?? "").trim();
    check(
      boolCheck(
        "deck: Später moves on to the next card",
        left !== "" && left !== first,
        `${first} → ${left}`,
      ),
    );
    await nav.getByRole("link", { name: "Sammlung", exact: true }).click({ timeout: SHORT_MS });
    await page.getByRole("heading", { level: 1, name: "Sammlung", exact: true }).waitFor({
      timeout: SHORT_MS,
    });
    await nav.getByRole("link", { name: "Entdecken", exact: true }).click({ timeout: SHORT_MS });
    await frontTitle(page).waitFor({ timeout: SHORT_MS });
    const back = ((await frontTitle(page).textContent()) ?? "").trim();
    check(
      boolCheck(
        "deck: back on Entdecken, the deck opens at the card that was in front when the keeper left",
        back !== "" && back === left,
        `opens at ${back || "no card"}, left at ${left || "no card"}`,
      ),
    );
    await shot("reopened");
  },
});
