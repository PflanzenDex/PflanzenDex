// US-QS-30: what the specs of the installed app without network share. The worker is part of the production build only
// (E2E_WEB_BUILD=1, `vite preview`), so a spec skips itself on the dev server.
import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/** "online" or "offline" as the page's own request sees it. Under the worker the request passes to the network. */
export const networkOf = (page: Page) =>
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

export const NOT_BUILT = "the worker is part of the production build only (E2E_WEB_BUILD=1)";

export async function hasWorker(page: Page): Promise<boolean> {
  const worker = await page.request.get("/sw.js");
  return (worker.headers()["content-type"] ?? "").includes("javascript");
}

/** Waits until the worker answers this page and holds the shell of the build. */
export async function workerHoldsTheShell(page: Page): Promise<void> {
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
}
