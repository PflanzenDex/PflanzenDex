import {
  createTestAccount,
  FOREIGN_AUDIENCE,
  foreignAudienceToken,
  liveSessionCount,
} from "../support/account";
import { axeReport } from "../support/axe";
import { signIn, expect, test } from "../support/fixtures";

// Core flow R0/R1: sign-in against the real Keycloak (US-ACC-01, E-03).
test.describe("US-ACC-01 sign-in", () => {
  test("US-ACC-01 start page offers create account and sign in", async ({ page }, info) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "PflanzenDéx" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Konto anlegen" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Anmelden" })).toBeVisible();
    await axeReport(page, info, "start", { blocking: true });
  });

  test("US-ACC-01 signing in shows the own account and persists after reloading", async ({
    page,
    account,
  }, info) => {
    await signIn(page, account);
    await page.getByRole("link", { name: "Konto", exact: true }).click();
    const index = page.getByRole("navigation", { name: "Abschnitte von Konto" });
    // On a phone "/account" is the index under the heading "Konto". From 1024 px Einstellungen opens beside the index
    // by itself and takes the main heading, the index stays (US-QS-17).
    if (info.project.name === "mobil") {
      await expect(page.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
    } else {
      await expect(page.getByRole("heading", { level: 1, name: "Einstellungen" })).toBeVisible();
      await expect(index).toBeVisible();
    }
    // The index shows name and e-mail in its profile row (US-QS-17).
    await expect(index.getByText(account.displayName, { exact: true })).toBeVisible();
    await expect(index.getByText(account.email, { exact: true })).toBeVisible();
    await axeReport(page, info, "account");
    // Only the profile row shows the e-mail; "Einstellungen" shows the name as its value.
    await index.getByRole("link", { name: account.email }).click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    // "Profil" shows its facts as plain rows, without a greeting (US-ACC-02, US-QS-32). On a wide screen the index shows name
    // and e-mail too, so each fact is read in its own row, named by its label.
    const fact = (label: string) =>
      page.getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
    await expect(fact("Anzeigename").getByText(account.displayName, { exact: true })).toBeVisible();
    await expect(fact("E-Mail").getByText(account.email, { exact: true })).toBeVisible();
    await page.reload();
    // After reloading the app is back on Heute, without signing in again at the sign-in service.
    await expect(page.locator("#inhalt")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Anmelden" })).toHaveCount(0);
  });

  test("US-ACC-01 wrong credentials stay with the sign-in service and let nobody into the app", async ({
    page,
    account,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Anmelden" }).click();
    await page.locator("#username").fill(account.email);
    await page.locator("#password").fill("falsches-Passwort-123");
    await page.locator("#kc-login").click();
    // The sign-in service's text says how to go on (US-QS-32, #2190); the refusal is the same for an unknown account.
    await expect(page.getByText(/E-Mail, Benutzername oder Passwort stimmen nicht/)).toBeVisible();
    // Still at the sign-in service, whichever port it runs on (E2E_KEYCLOAK_URL).
    await expect(page).toHaveURL(/\/realms\/pflanzendex\//);
  });

  test("US-ACC-01 signing out ends the session and says so", async ({ page, account }) => {
    await signIn(page, account);
    await page.getByRole("link", { name: "Konto", exact: true }).click();
    // Q-154: no dialog; the row signs out at once.
    await page.getByRole("button", { name: "Abmelden", exact: true }).click();
    await expect(page.getByText("Du bist abgemeldet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Anmelden" })).toBeVisible();
  });
});

// US-ACC-01 another account (issue 667): the way out of a live sign-in at the sign-in service, end to end.
test.describe("US-ACC-01 another account", () => {
  test("US-ACC-01 a live sign-in at the sign-in service ends first, then the other person signs in", async ({
    page,
    account,
  }) => {
    const other = await createTestAccount();
    await signIn(page, account);
    // The state of the bug: the app holds no sign-in any more (cleared storage), the sign-in service still does.
    // The silent attempt was made once in this tab already, so the welcome page shows. The tab still knows of the live
    // session: the sign-in returned a token to it, and sessionStorage survives the reload (US-QS-32).
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await page.getByRole("button", { name: "Konto wechseln" }).click();
    // Without an id token the sign-in service asks once before it ends the session. Then the sign-in form opens for the
    // other account at once, with no welcome page in between (owner decision 2026-11-14).
    await page.getByRole("button", { name: "Abmelden", exact: true }).click();
    await expect(page).toHaveURL(/\/realms\/pflanzendex\//);
    await expect(page.locator("#username")).toBeVisible();
    await page.locator("#username").fill(other.email);
    await page.locator("#password").fill(other.password);
    await page.locator("#kc-login").click();
    await expect(page.locator("#inhalt")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    // The return lands on "/", which redirects to "Heute" once the session is known; the heading shows before that, and a
    // click on "Konto" before the redirect is overridden by it (issue 2535, as in signIn).
    await expect(page).toHaveURL(/\/today/);
    await page.getByRole("link", { name: "Konto", exact: true }).click();
    const index = page.getByRole("navigation", { name: "Abschnitte von Konto" });
    await expect(index.getByText(other.email, { exact: true })).toBeVisible();
    await expect(index.getByText(account.email, { exact: true })).toHaveCount(0);
  });

  test("US-ACC-01 Konto anlegen with a live sign-in of another person ends it first, then the registration opens", async ({
    page,
    account,
  }) => {
    await signIn(page, account);
    // The state of the bug: the app holds no sign-in any more, the sign-in service still holds the session of `account`.
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    const shown: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) shown.push(frame.url());
    });
    await page.getByRole("button", { name: "Konto anlegen" }).click();
    // The registration form of the sign-in service; the refusal "already signed in with another user" would come at the end.
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page).toHaveURL(/\/realms\/pflanzendex\//);
    await expect.poll(() => liveSessionCount(account)).toBe(0);
    // The session ends without a logout page of the sign-in service (it has the id token of the session).
    expect(shown.some((url) => url.includes("/openid-connect/logout"))).toBe(false);
  });

  test("US-ACC-01 Konto anlegen without a sign-in opens the registration directly, with no sign-out page", async ({
    page,
  }) => {
    await page.goto("/");
    const shown: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) shown.push(frame.url());
    });
    await page.getByRole("button", { name: "Konto anlegen" }).click();
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page).toHaveURL(/\/realms\/pflanzendex\//);
    expect(shown.some((url) => url.includes("/openid-connect/logout"))).toBe(false);
  });
});

// Issue 204: the audience check against tokens of the real Keycloak, not only against test keys.
test.describe("US-ACC-01 token audience", () => {
  test("US-ACC-01 a real token for another audience is refused by the API", async ({
    request,
    account,
  }) => {
    const token = await foreignAudienceToken(account);
    const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as {
      aud: string[];
      iss: string;
    };
    // Signature, issuer and expiry are fine, so the audience is the only reason left for the refusal.
    expect(claims.aud).toContain(FOREIGN_AUDIENCE);
    expect(claims.aud).not.toContain("pflanzendex-api");
    expect(claims.iss).toMatch(/\/realms\/pflanzendex$/);
    const port = process.env["E2E_API_PORT"] ?? "3000";
    const res = await request.get(`http://localhost:${port}/account`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "not_signed_in" } });
  });
});
