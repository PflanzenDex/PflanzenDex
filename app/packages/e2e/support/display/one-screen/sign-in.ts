import { test as base, type Browser, type BrowserContext } from "@playwright/test";
import { settle } from "./fit";
import { signInFailureMessage, watchSetCookies } from "./sign-in.diagnose";
import { FOLDER_VARIABLE, sharedSignIn } from "./sign-in.shared";
import { keepRealmCookiesOnHttp } from "./sign-in.webkit";

// Sign-in of the one-screen gate (issue 1137, QG-U8): the dev accounts test, test2 and test3 of the realm import and the
// accounts test4, test5 and test6 that the states profile creates, and the empty account test7 that both profiles create
// (issue 2500; docs/guides/reference/app.md) sign in through the real sign-in page, each with its own user name and the one
// demo password.

export const WEB = `http://localhost:${process.env["E2E_WEB_PORT"] ?? "5173"}`;
export const PASSWORD = "testtest12";

/**
 * The time limit of one action of a browser context of the gates: a click, a fill, a wait for a selector (issue 2918). Playwright
 * waits without a limit by default, so an action the page never answers held a device-check cell until its test timeout.
 */
export const STEP_MS = 20_000;
/** The time limit of a page load or a redirect of a context of the gates (issue 2918). */
export const NAV_MS = 45_000;

export type SignedInState = Awaited<ReturnType<BrowserContext["storageState"]>>;
type States = (account: string, maxAgeMs?: number) => Promise<SignedInState | undefined>;

/**
 * Signs in through the real sign-in page and returns the state of that session with its own tokens (never a shared one). Every step
 * has a time limit, so a sign-in the browser refuses ends in an error that names the step, the page, the cookies by name and the
 * Set-Cookie lines (issue 2918), instead of waiting for the test timeout.
 */
export async function signInState(browser: Browser, account: string): Promise<SignedInState> {
  const context = await browser.newContext({ locale: "de-DE" });
  context.setDefaultTimeout(STEP_MS);
  context.setDefaultNavigationTimeout(NAV_MS);
  // WebKit keeps no Secure cookie from http://localhost (issue 2918); Chromium needs no rewrite and runs unchanged.
  if (browser.browserType().name() === "webkit") await keepRealmCookiesOnHttp(context);
  const page = await context.newPage();
  const setCookies = watchSetCookies(page);
  let step = "open the start page";
  try {
    await page.goto(WEB + "/");
    step = "press the sign-in button";
    await page
      .getByRole("button", { name: /anmelden/i })
      .first()
      .click();
    step = "fill in the user name";
    await page.locator("#username").fill(account);
    step = "fill in the password";
    await page.locator("#password").fill(PASSWORD);
    step = "submit the sign-in form";
    await page.locator("#kc-login").click();
    step = "return to the app";
    await page.waitForURL(`${WEB}/**`);
  } catch (error) {
    const text = await page
      .locator("body")
      .innerText({ timeout: 2_000 })
      .catch(() => "");
    const cookies = await context
      .cookies()
      .then((all) => all.map((cookie) => cookie.name))
      .catch(() => []);
    const message = signInFailureMessage({
      account,
      step,
      cause: error,
      url: page.url(),
      text,
      cookies,
      setCookies,
    });
    await context.close().catch(() => undefined);
    throw new Error(message, { cause: error });
  }
  await settle(page, 1500);
  const state = await context.storageState();
  await context.close();
  return state;
}

// Signs in per worker and account and reuses the state, but only for 4 minutes: access tokens live 300 s and refresh
// tokens rotate (realm import), so an older snapshot gets signed out once another context has refreshed it.
const FRESH_MS = 240_000;
/**
 * The oldest state for a test in which no context may renew the session (issue 3299): the app renews a token 60 s before it
 * expires, so 240 s after the sign-in, and a test of the one-screen project ends within its 150 s time limit.
 */
export const NO_RENEWAL_MS = 90_000;
export const test = base.extend<object, { states: States }>({
  states: [
    async ({ browser }, use) => {
      const cache = new Map<string, { at: number; state: ReturnType<States> }>();
      await use(async (account, maxAgeMs = FRESH_MS) => {
        if (account === "anon") return undefined;
        // The UI gates share one session per account between their workers (issue 3309), always young enough that no context
        // renews it.
        const folder = process.env[FOLDER_VARIABLE];
        if (folder)
          return sharedSignIn(
            folder,
            `${browser.browserType().name()}-${account}`,
            Math.min(maxAgeMs, NO_RENEWAL_MS),
            () => signInState(browser, account),
          );
        const known = cache.get(account);
        if (known && Date.now() - known.at < maxAgeMs) return known.state;
        const state = signInState(browser, account);
        cache.set(account, { at: Date.now(), state });
        return state;
      });
    },
    { scope: "worker" },
  ],
});
