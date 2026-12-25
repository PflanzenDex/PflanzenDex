import { signIn, expect, test } from "../support/fixtures";

// US-ACC-01, issue 3246: a page that Back restores from the browser's back/forward cache loads again when the sign-in kept on
// the device is gone. Playwright's headless shell blocks the cache (BackForwardCacheDisabledForDelegate); this file turns the
// cache on and uses the full Chromium, which restores a left page.
test.use({
  launchOptions: { channel: "chromium", ignoreDefaultArgs: ["--disable-back-forward-cache"] },
});

test.describe("US-ACC-01 a page restored from the back/forward cache after a sign-out", () => {
  test("US-ACC-01 a restored signed-in page loads again when the kept sign-in is gone (issue 3246)", async ({
    page,
    account,
  }) => {
    // Every page load reports its pageshow to the test. A restored page keeps its script context, so the report of the
    // cached copy arrives with persisted set (issue 3246: the restore must really happen, or the test proves nothing).
    const restores: boolean[] = [];
    await page.exposeBinding("reportPageshow", (_source, persisted: boolean) => {
      restores.push(persisted);
    });
    await page.addInitScript(() => {
      window.addEventListener("pageshow", (event) => {
        (window as unknown as { reportPageshow: (p: boolean) => void }).reportPageshow(
          event.persisted,
        );
      });
    });
    await signIn(page, account);
    await page.goto("/collection");
    await expect(page.locator("#inhalt")).toBeVisible();
    // The page is left once its requests are done: a request in flight keeps a page out of the cache.
    await page.waitForLoadState("networkidle");
    await page.goto("/today");
    await expect(page.locator("#inhalt")).toBeVisible();
    // The keeper signs out in another tab of the device: the sign-in the library keeps here goes (the same storage).
    await page.evaluate(() => {
      for (const key of Object.keys(window.localStorage))
        if (key.startsWith("oidc.user:")) window.localStorage.removeItem(key);
    });
    // A restored page fires no load event: the Back navigation counts as done when it is committed.
    await page.goBack({ waitUntil: "commit" });
    await expect.poll(() => restores).toContain(true);
    await expect(page.getByRole("button", { name: "Anmelden" })).toBeVisible();
  });
});
