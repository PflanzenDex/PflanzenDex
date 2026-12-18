import { settle } from "../../../display/one-screen/fit";
import { PASSWORD } from "../../../display/one-screen/sign-in";
import { boolCheck } from "../../check";
import { defineFlow, type FlowContext } from "../../flow";

// FX-56 (issue 2878, item 5): the sign-in page of the sign-in service (Keycloak) works with the keyboard only. The welcome page's
// "anmelden" takes Enter, the user name has the focus, Tab moves to the password, and Enter in the password field signs in: the app
// shell shows. The demo account test2 signs in; each cell starts with an empty session, so the flow repeats. No pointer is used.

const SHORT_MS = 10_000;
const LONG_MS = 20_000;
const ACCOUNT = "test2";

type Page = FlowContext["page"];

/** The id of the focused element, "" when the focus is on the body. */
const activeId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? "");

export default defineFlow({
  name: "sign-in-keyboard",
  title:
    "Anmelden mit der Tastatur: Benutzername, Tab zum Passwort, Enter meldet an und die App öffnet sich",
  screen: "welcome-keycloak-anmelden",
  run: async (ctx) => {
    const { page, base } = ctx;
    await page.goto(`${base}/`);
    await settle(page);
    await page
      .getByRole("button", { name: /anmelden/i })
      .first()
      .focus({ timeout: SHORT_MS });
    await page.keyboard.press("Enter");
    const user = page.locator("#username");
    await user.waitFor({ state: "visible", timeout: LONG_MS });
    const first = await activeId(page);
    ctx.check(
      boolCheck(
        "sign-in: the user name field has the focus when the sign-in page opens",
        first === "username",
        first === "" ? "body" : first,
      ),
    );
    if (first !== "username") await user.focus({ timeout: SHORT_MS });
    await ctx.shot("sign-in-page");
    await page.keyboard.type(ACCOUNT);
    ctx.check(
      boolCheck(
        "sign-in: the typed user name lands in the user name field",
        (await user.inputValue({ timeout: SHORT_MS }).catch(() => "")) === ACCOUNT,
        "typed",
      ),
    );
    await page.keyboard.press("Tab");
    const second = await activeId(page);
    ctx.check(
      boolCheck(
        "sign-in: Tab moves from the user name to the password",
        second === "password",
        second === "" ? "body" : second,
      ),
    );
    if (second !== "password") await page.locator("#password").focus({ timeout: SHORT_MS });
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press("Enter");
    const shown = await page
      .locator("#inhalt")
      .waitFor({ state: "visible", timeout: LONG_MS })
      .then(
        () => true,
        () => false,
      );
    ctx.check(
      boolCheck(
        "sign-in: Enter in the password field signs in; the app shell shows",
        shown,
        shown ? "shown" : "not shown",
      ),
    );
    await settle(page);
    await ctx.shot("signed-in");
  },
});
