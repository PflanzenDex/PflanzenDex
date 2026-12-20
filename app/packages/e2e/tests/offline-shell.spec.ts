import type { Page } from "@playwright/test";
import { expect, signIn, test } from "../support/fixtures";

// US-QS-30 · The installed app starts without network (issue 1687). The worker answers a navigation that the network fails for
// with the app shell of the running build, so the app opens instead of Chrome's offline page. The worker is part of the
// production build only (E2E_WEB_BUILD=1, `vite preview`): on the dev server the test is skipped. It runs in the project
// `offline-shell`: shard 1 of `make ui-gates` (once per run; the other shards match no spec), and `pnpm run offline-shell` locally.

/** "online" or "offline" as the page's own request sees it. Under the worker the request passes to the network. */
const networkOf = (page: Page) =>
  page.evaluate(async () => {
    try {
      await fetch("/sw.js", { cache: "no-store" });
      return "online";
    } catch {
      return "offline";
    }
  });

/** Whether the page is answered by the worker (its controller is set). */
const controlledBy = (page: Page) =>
  page.evaluate(() => navigator.serviceWorker.controller !== null);

test.describe("US-QS-30 the app starts without network", () => {
  test("US-QS-30 a reload without network opens the app from the shell that the worker stored", async ({
    page,
    context,
    account,
  }) => {
    const worker = await page.request.get("/sw.js");
    test.skip(
      !(worker.headers()["content-type"] ?? "").includes("javascript"),
      "the worker is part of the production build only (E2E_WEB_BUILD=1)",
    );
    await signIn(page, account);
    await page.goto("/collection");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

    // The worker registers at idle after the load and its first install claims the open page. A page that loaded before
    // that is reloaded once, so the offline reload below is answered by the worker.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page
      .waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
        timeout: 15_000,
      })
      .catch(() => page.reload());
    await expect.poll(() => controlledBy(page)).toBe(true);
    // The install stored the shell of this build beside its files (US-QS-30).
    await expect
      .poll(() => page.evaluate(async () => (await caches.match("/index.html")) !== undefined))
      .toBe(true);

    expect(await networkOf(page)).toBe("online");
    await context.setOffline(true);
    // The probe goes through the worker too: it fails only when the worker's own network request fails as well.
    await expect.poll(() => networkOf(page)).toBe("offline");

    // Without the worker this reload ends on Chrome's offline page and `reload` rejects with ERR_INTERNET_DISCONNECTED.
    await page.reload();
    await expect(page).toHaveURL(/\/collection/);
    // The app frame renders with its page heading. The last loaded data is not shown yet: nothing keeps the queries across a
    // reload.
    await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
  });
});
