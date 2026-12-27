import type { Page } from "@playwright/test";
import {
  expect,
  expectAnnounced,
  openFirstPlant,
  proposeSpecies,
  signIn,
  test,
  uniqueLatin,
} from "../support/fixtures";
import { saveNewPlant } from "../support/new-plant";
import { servePictures, picturesAfterSignOut, storedPictures } from "../support/small-photos";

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

const NOT_BUILT = "the worker is part of the production build only (E2E_WEB_BUILD=1)";

async function hasWorker(page: Page): Promise<boolean> {
  const worker = await page.request.get("/sw.js");
  return (worker.headers()["content-type"] ?? "").includes("javascript");
}

/** Waits until the worker answers this page and holds the shell of the build. */
async function workerHoldsTheShell(page: Page): Promise<void> {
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

/** The entries that wait on this device (`shared/platform/outbox/store.ts`): where each goes. */
const waitingEntries = (page: Page) =>
  page.evaluate(() =>
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith("pflanzendex.outbox:"))
      .map((key) => (JSON.parse(window.localStorage.getItem(key) ?? "{}") as Waiting).request.url),
  );
type Waiting = { request: { url: string } };

/** The measurements the server holds, read with the token of the page. */
const measurementsAt = async (page: Page, url: string): Promise<unknown[]> => {
  const token = await page.evaluate(() => {
    const key = Object.keys(window.localStorage).find((k) => k.startsWith("oidc.user:")) ?? "";
    return (JSON.parse(window.localStorage.getItem(key) ?? "{}") as { access_token: string })
      .access_token;
  });
  const answer = await page.request.get(url, { headers: { Authorization: `Bearer ${token}` } });
  expect(answer.status()).toBe(200);
  return ((await answer.json()) as { measurements: unknown[] }).measurements;
};

test.describe("US-QS-30 the app starts without network", () => {
  test("US-QS-30 a reload without network opens the app from the shell that the worker stored", async ({
    page,
    context,
    account,
  }) => {
    test.skip(!(await hasWorker(page)), NOT_BUILT);
    await signIn(page, account);
    await page.goto("/collection");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await workerHoldsTheShell(page);

    expect(await networkOf(page)).toBe("online");
    await context.setOffline(true);
    // The probe goes through the worker too: it fails only when the worker's own network request fails as well.
    await expect.poll(() => networkOf(page)).toBe("offline");

    // Without the worker this reload ends on Chrome's offline page and `reload` rejects with ERR_INTERNET_DISCONNECTED.
    await page.reload();
    await expect(page).toHaveURL(/\/collection/);
    await expect(page.getByRole("heading", { level: 1, name: "Sammlung" })).toBeVisible();
  });

  test("US-QS-30 a measurement logged without network survives a restart and reaches the server exactly once", async ({
    page,
    context,
    account,
  }) => {
    test.skip(!(await hasWorker(page)), NOT_BUILT);
    await signIn(page, account);
    await workerHoldsTheShell(page);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await saveNewPlant(page);
    await openFirstPlant(page);
    await page.getByRole("button", { name: /^Messen: / }).click();
    const form = page.getByRole("form", { name: "Messung erfassen" });
    await expect(form).toBeVisible();

    await context.setOffline(true);
    await expect.poll(() => networkOf(page)).toBe("offline");
    await form.getByLabel(/^Messwert/).fill("12,5");
    await page.getByRole("button", { name: "Messung sichern" }).click();
    // The queued entry closes "Messen" (US-QS-32) and the banner names it (P-10).
    await expect(page.getByRole("dialog", { name: "Messen" })).toHaveCount(0);
    const banner = page.getByText(
      /^Du bist offline\. Wird gesendet, .+: Messung von „.+“ eingetragen/,
    );
    await expect(banner.first()).toBeVisible();
    const [url] = await waitingEntries(page);
    expect(url).toMatch(/\/measurements$/);

    // Closed and opened again without network: the app starts with what it kept, and the banner names the entry.
    await page.reload();
    await expect(banner.first()).toBeVisible();

    // The network is back: the app sends what waited.
    await context.setOffline(false);
    await expectAnnounced(page, /Nachträglich gesendet: Messung von/);
    expect(await waitingEntries(page)).toEqual([]);
    expect(await measurementsAt(page, url ?? "")).toHaveLength(1);
  });
});

test.describe("US-QS-30 the last loaded data shows without network", () => {
  test("US-QS-30 the collection and a plant opened online show their last data with its day after a restart without network", async ({
    page,
    context,
    account,
  }) => {
    test.skip(!(await hasWorker(page)), NOT_BUILT);
    await signIn(page, account);
    await workerHoldsTheShell(page);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await saveNewPlant(page);
    const plants = page.getByRole("grid", { name: "Pflanzen" });
    await expect(plants.getByRole("link").first()).toBeVisible();
    await openFirstPlant(page);
    const title = page.getByRole("heading", { level: 1 });
    const name = await title.innerText();
    const stand = page.getByText(/^Stand: .+, \d{2}:\d{2} Uhr$/);
    await expect(stand).toHaveCount(0);

    await context.setOffline(true);
    await expect.poll(() => networkOf(page)).toBe("offline");
    await page.reload();
    await expect(title).toHaveText(name);
    await expect(stand).toBeVisible();

    await page.goto("/collection");
    await expect(plants.getByRole("link").first()).toBeVisible();
    await expect(stand).toBeVisible();
  });
});

test.describe("US-QS-30 a small picture of an own plant stays on the device", () => {
  test("US-QS-30 the picture of an own plant shows without network and is gone after sign-out", async ({
    page,
    context,
    account,
  }) => {
    test.skip(!(await hasWorker(page)), NOT_BUILT);
    await signIn(page, account);
    await workerHoldsTheShell(page);
    await proposeSpecies(page, uniqueLatin("Echeveria"));
    await saveNewPlant(page);
    const pictures = await servePictures(context);
    await page.goto("/collection");
    const plants = page.getByRole("grid", { name: "Pflanzen" });
    await expect(plants.locator("img").first()).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => storedPictures(page)).toBeGreaterThan(0);
    // Without network the thumbnail comes from the device: its request fails here.
    pictures.serving = false;
    await context.setOffline(true);
    await expect.poll(() => networkOf(page)).toBe("offline");
    await page.reload();
    await expect(plants.locator("img").first()).toHaveAttribute("src", /^blob:/);
    pictures.serving = true;
    await context.setOffline(false);
    await page.getByRole("link", { name: "Konto", exact: true }).click();
    expect(await picturesAfterSignOut(page)).toBe(0);
  });
});
