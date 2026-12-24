import { signIn, expect, test } from "../support/fixtures";

// US-ACC-01, issue 3215: one press of Back after a sign-in leaves the app. The sign-in service never comes back into view
// through Back; the history holds the app's address where the sign-in began, then the page before the app (about:blank).
test.describe("US-ACC-01 Back after the sign-in", () => {
  test("US-ACC-01 one press of Back after the sign-in leaves the app", async ({
    page,
    account,
  }) => {
    await signIn(page, account);
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
  });

  test("US-ACC-01 one press of Back leaves the app also after a sign-in that began on another address", async ({
    page,
    account,
  }) => {
    await page.goto("/collection");
    await page.getByRole("button", { name: "Anmelden" }).click();
    await page.locator("#username").fill(account.email);
    await page.locator("#password").fill(account.password);
    await page.locator("#kc-login").click();
    await expect(page.locator("#inhalt")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
  });

  test("US-ACC-01 one press of Back leaves the app after a wrong password and the right one", async ({
    page,
    account,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Anmelden" }).click();
    await page.locator("#username").fill(account.email);
    await page.locator("#password").fill("falsches-Passwort-123");
    await page.locator("#kc-login").click();
    await expect(page.getByText(/E-Mail, Benutzername oder Passwort stimmen nicht/)).toBeVisible();
    await page.locator("#password").fill(account.password);
    await page.locator("#kc-login").click();
    await expect(page.locator("#inhalt")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
  });

  // Not covered yet (issue 3215, open gap): after "Konto wechseln" one Back still lands on Keycloak's logout page, because the
  // switch's logout leaves that page in the history below the app. The design of US-ACC-01 covers the sign-in only.
});
