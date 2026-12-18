import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { defineFlow, type FlowContext } from "../../flow";

// FX-56 (issue 2878, item 5): "Registrieren" on the sign-in page, reached by the keyboard. The form is only looked at: the flow
// never submits it, so no account is created (the sign-up is a manual check).

const SHORT_MS = 10_000;
const LONG_MS = 20_000;

type Page = FlowContext["page"];

export default defineFlow({
  name: "sign-up-view",
  title:
    "Registrieren: der Link ist mit der Tastatur erreichbar, und das Formular zeigt seine Felder (ohne Absenden)",
  screen: "welcome-keycloak-registrieren",
  run: async (ctx) => {
    const { page, base } = ctx;
    await page.goto(`${base}/`);
    await settle(page);
    await page
      .getByRole("button", { name: /anmelden/i })
      .first()
      .focus({ timeout: SHORT_MS });
    await page.keyboard.press("Enter");
    await page.locator("#username").waitFor({ state: "visible", timeout: LONG_MS });
    const link = page.locator('a[href*="registration"]').first();
    await link.focus({ timeout: SHORT_MS });
    await page.keyboard.press("Enter");
    await page.waitForURL(/registration/, { timeout: LONG_MS }).catch(() => undefined);
    const fields = await countFields(page);
    ctx.check(
      boolCheck("sign-up: the form shows its input fields", fields >= 2, `${fields} fields`),
    );
    await ctx.shot("sign-up-form");
    const reached = await page.keyboard.press("Tab").then(
      async () => (await page.evaluate(() => document.activeElement?.tagName ?? "")) !== "BODY",
      () => false,
    );
    ctx.check(
      boolCheck("sign-up: Tab moves the focus into the form", reached, reached ? "moved" : "body"),
    );
    await settle(page);
  },
});

/** Visible text and e-mail inputs of the form (no submit is pressed). */
async function countFields(page: Page): Promise<number> {
  return page
    .locator('input:not([type="hidden"]):not([type="submit"]):not([type="button"])')
    .count()
    .catch(() => 0);
}
