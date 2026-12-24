import type { Page } from "@playwright/test";
import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { shownWithin } from "../../check.page";
import { defineFlow, type FlowContext } from "../../flow";
import { oneAtATime } from "../../one-at-a-time";
import { markOnPlantPage } from "../../plant/steps";
import {
  KEEPERS,
  LONG_MS,
  createPlant,
  factsShown,
  makeWish,
  repotInto,
  setKeeper,
} from "./switched-off";

// FX-87 (issue 3008): the switched-off functions. The flow makes a plant "DC <code>" with a pot and a repot, and a wish, then
// switches off the keeper's switches of "Umtopfen", "Neue Blätter" and "Wunschliste". The plant keeps its last repot and its pot
// in the overview (P-10, P-12), the history shows no "Blatt festhalten", the functions row says how many wishes stay saved, and the
// switches are on again at the end (also after a failed check).

/** The plant's page without its query (a sheet address would open a layer on the next visit). */
function plantPageOf(page: Page): string {
  const url = new URL(page.url());
  url.search = "";
  url.hash = "";
  return url.toString();
}

/** Makes the plant with its marker, a repot into its pot and a wish; the page of the plant is open at the end. */
async function prepare(ctx: FlowContext, code: string): Promise<string | null> {
  const { page, base, check } = ctx;
  const failed = await createPlant(page, base, code);
  check(
    boolCheck(
      "create: the plant of the species is saved and its page opens",
      failed === null,
      failed ?? "open",
    ),
  );
  if (failed !== null) {
    await ctx.shot("create-failed");
    return null;
  }
  await markOnPlantPage(ctx, code);
  const repot = await repotInto(page, `${code} Topf`);
  check(
    boolCheck(
      "repot: Umtopfen eintragen saves the repot into the pot",
      repot === null,
      repot ?? "saved",
    ),
  );
  const url = plantPageOf(page);
  await page.goto(`${base}/collection?view=equipment&sheet=wishes`);
  await settle(page);
  const wished = await makeWish(page, code);
  check(
    boolCheck(
      "wish: a wish of the flow is saved (the wishlist keeps data)",
      wished,
      wished ? "saved" : "missing",
    ),
  );
  return url;
}

/** The switches of the three functions go off; the functions row says how many wishes stay saved. */
async function switchOff(ctx: FlowContext): Promise<void> {
  const { page, base, check, shot } = ctx;
  await page.goto(`${base}/account/functions`);
  await settle(page);
  for (const keeper of KEEPERS) {
    const off = await setKeeper(page, keeper, false);
    check(boolCheck(`switch: "${keeper.layer}" is switched off`, off.ok, off.ok ? "off" : off.why));
  }
  await settle(page);
  const kept = await shownWithin(
    page.getByText(/^(\d+ Wünsche bleiben|1 Wunsch bleibt) gespeichert\.$/).first(),
    LONG_MS,
  );
  check(
    boolCheck(
      'functions: the wishlist row says "n Wünsche bleiben gespeichert."',
      kept,
      kept ? "shown" : "missing",
    ),
  );
  await shot("switched-off-functions");
}

/** The plant keeps its repot and its pot in the overview, and its history has no "Blatt festhalten". */
async function judge(ctx: FlowContext, url: string): Promise<void> {
  const { page, check, shot } = ctx;
  await page.goto(url);
  await settle(page);
  await page.getByRole("tab", { name: "Überblick", exact: true }).click({ timeout: LONG_MS });
  const facts = await factsShown(page);
  check(
    boolCheck(
      "overview: Zuletzt umgetopft is still shown",
      facts.last,
      facts.last ? "shown" : "missing",
    ),
  );
  check(boolCheck("overview: the pot is still shown", facts.pot, facts.pot ? "shown" : "missing"));
  await page.getByRole("tab", { name: "Verlauf", exact: true }).click({ timeout: LONG_MS });
  await settle(page);
  const leaves = await page.getByRole("button", { name: /^Blatt festhalten/ }).count();
  check(
    boolCheck(
      "history: no Blatt festhalten control while the switch is off",
      leaves === 0,
      `${leaves} controls`,
    ),
  );
  await shot("switched-off-history");
}

export default defineFlow({
  name: "switched-off-functions",
  title:
    "Ausgeschaltete Funktionen: Umtopfen, Neue Blätter und Wunschliste aus, Daten bleiben sichtbar und gespeichert (FX-87)",
  screen: "account-functions",
  run: async (ctx) => {
    const { page, base, check } = ctx;
    const code = `DC ${Date.now().toString(36).slice(-5)}`;
    await oneAtATime(page, "switched-off-functions", async () => {
      try {
        const url = await prepare(ctx, code);
        if (url === null) return;
        await switchOff(ctx);
        await judge(ctx, url);
      } finally {
        await page.goto(`${base}/account/functions`);
        await settle(page);
        for (const keeper of KEEPERS) {
          const on = await setKeeper(page, keeper, true);
          check(
            boolCheck(
              `restore: "${keeper.layer}" is switched on again`,
              on.ok,
              on.ok ? "on" : on.why,
            ),
          );
        }
      }
    });
  },
});
