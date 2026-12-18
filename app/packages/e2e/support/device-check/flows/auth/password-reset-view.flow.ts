import { settle } from "../../../display/one-screen/fit";
import { boolCheck } from "../../check";
import { defineFlow, type FlowContext } from "../../flow";

// FX-56 (issue 2878, item 5): "Passwort vergessen?" on the sign-in page, by the keyboard. The reset form takes the user name,
// Enter sends the reset, and the local mail catcher (Mailpit) receives the mail. The flow never opens the link in the mail and
// never sets a password: the set-password page stays a manual check (it would change the account's password).

const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const ACCOUNT = "test2";
const MAILPIT = "http://localhost:18025";

type Page = FlowContext["page"];

/** The focused element's id, "" on the body. */
const activeId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? "");

/** The number of mails the mail catcher holds; -1 when it does not answer. */
async function mailTotal(page: Page): Promise<number> {
  const res = await page.request
    .get(`${MAILPIT}/api/v1/messages?limit=1`, { timeout: SHORT_MS })
    .catch(() => null);
  if (!res || !res.ok()) return -1;
  const json = (await res.json().catch(() => ({}))) as { total?: number };
  return json.total ?? -1;
}

export default defineFlow({
  name: "password-reset-view",
  title:
    "Passwort vergessen: das Formular nimmt den Benutzernamen, Enter sendet, und die Mail kommt an",
  screen: "welcome-keycloak-passwort-vergessen",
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
    const link = page.locator('a[href*="reset-credentials"]').first();
    await link.focus({ timeout: SHORT_MS });
    await page.keyboard.press("Enter");
    await page.waitForURL(/reset-credentials/, { timeout: LONG_MS }).catch(() => undefined);
    const focused = await activeId(page);
    ctx.check(
      boolCheck(
        "reset: the user name field of the reset form has the focus",
        focused === "username",
        focused === "" ? "body" : focused,
      ),
    );
    if (focused !== "username") await page.locator("#username").focus({ timeout: SHORT_MS });
    await ctx.shot("reset-form");
    const before = await mailTotal(page);
    await page.keyboard.type(ACCOUNT);
    await page.keyboard.press("Enter");
    // The mail arrives a moment later; the catcher's total is read until it grows or the time is up.
    const deadline = Date.now() + LONG_MS;
    let after = await mailTotal(page);
    while (after <= before && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      after = await mailTotal(page);
    }
    ctx.check(
      boolCheck(
        "reset: the reset mail reaches the local mail catcher (Mailpit)",
        before >= 0 && after > before,
        `${before} -> ${after}`,
      ),
    );
    await settle(page);
    await ctx.shot("reset-sent");
  },
});
