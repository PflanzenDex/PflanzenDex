import { signIn, expect, test } from "../support/fixtures";

// US-ACC-01 renewal at the start (issue 3343): a kept sign-in after an update or a restart is renewed, not refused.
test.describe("US-ACC-01 renewal at the start", () => {
  test("US-ACC-01 a kept sign-in whose token ran out is renewed when the app opens, so the keeper stays signed in (issue 3343)", async ({
    page,
    account,
  }) => {
    await signIn(page, account);
    // The state after an update or a restart: the access token ran out while the app was closed, and the sign-in service's
    // session cookies are gone. The kept sign-in still has its refresh token, so it is renewed; no sign-in page and no
    // welcome page show (a refused silent check would show the welcome page).
    await page.context().clearCookies();
    await page.evaluate(() => {
      for (const key of Object.keys(window.localStorage)) {
        if (!key.startsWith("oidc.user:")) continue;
        const kept = JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<
          string,
          unknown
        >;
        window.localStorage.setItem(
          key,
          JSON.stringify({ ...kept, expires_at: Math.floor(Date.now() / 1000) - 60 }),
        );
      }
    });
    await page.reload();
    await expect(page.locator("#inhalt")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Anmelden" })).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/realms\/pflanzendex\//);
    // The renewal stored a token that runs on.
    const runsOn = () =>
      page.evaluate(() => {
        const key = Object.keys(window.localStorage).find((k) => k.startsWith("oidc.user:"));
        const kept = key
          ? (JSON.parse(window.localStorage.getItem(key) ?? "{}") as { expires_at?: number })
          : {};
        return (kept.expires_at ?? 0) > Date.now() / 1000;
      });
    await expect.poll(runsOn).toBe(true);
  });
});
