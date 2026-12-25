import { expect, test, type Page } from "@playwright/test";
import { LOADING_LINE_MS, lineDelay, type LoadAt } from "./one-screen.load.cases";
import { insertProbe, loadProbe } from "./one-screen.load.hold";

// Self-tests of the probe that notes the box of the quiet line (US-QS-32, issue 3263): a page inserts a skeleton box, its timer for
// the quiet line starts in the same task, and the task goes on for 120 ms (the rest of a React commit). The wait for the line must
// still be read from the insert, not from the end of the task. Runs in the browser of the one-screen gate on pages set in place.
// Registered from one-screen.checks.ts.

const BLOCK_MS = 120;
const PAGE = "<main></main><script>";

/** The box goes in, the timer of the line starts in the same task, and the task blocks BLOCK_MS more. */
const BLOCKED_INSERT = `${PAGE}
  const box = document.createElement("div");
  box.setAttribute("data-skeleton-line", "");
  document.querySelector("main").appendChild(box);
  setTimeout(() => {
    const line = document.createElement("span");
    line.setAttribute("data-loading-line", "");
    box.appendChild(line);
  }, ${LOADING_LINE_MS});
  const end = performance.now() + ${BLOCK_MS};
  while (performance.now() < end) {}
</script>`;

/** The box and its line go in within one task: the line shows at once. */
const AT_ONCE = `${PAGE}
  const box = document.createElement("div");
  box.setAttribute("data-skeleton-line", "");
  const line = document.createElement("span");
  line.setAttribute("data-loading-line", "");
  box.appendChild(line);
  document.querySelector("main").appendChild(box);
</script>`;

/** Serves the html as a page of its own: a navigation runs the init scripts on it, as in the app (setContent does not). */
async function open(page: Page, html: string): Promise<void> {
  await page.route("http://probe.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: html }),
  );
  await page.goto("http://probe.test/");
}

/** Sets the page, runs the probe (with the insert hook, or the observer alone) and returns the times once the line came. */
async function probed(page: Page, html: string, insert: boolean): Promise<LoadAt> {
  if (insert) await page.addInitScript(insertProbe);
  await page.addInitScript(loadProbe, "main");
  await open(page, html);
  await page.waitForFunction(
    () => (window as unknown as { __loadAt?: LoadAt }).__loadAt?.line !== undefined,
    undefined,
    { timeout: 5000 },
  );
  return page.evaluate(() => (window as unknown as { __loadAt?: LoadAt }).__loadAt ?? {});
}

export function loadProbeSelfTests(): void {
  test("US-QS-32 the quiet line reads 1 s from the insert of its box, though a 120 ms block follows in the same task (issue 3263)", async ({
    page,
  }) => {
    const wait = lineDelay(await probed(page, BLOCKED_INSERT, true));
    expect(wait, "the box and the line both showed").not.toBeNull();
    expect(
      wait,
      "the wait is the timer of the line, not shortened by the block",
    ).toBeGreaterThanOrEqual(LOADING_LINE_MS - 10);
  });

  test("US-QS-32 the observer alone reads the box after its task, so the same block shortens the wait below the 950 ms of the check (issue 3263)", async ({
    page,
  }) => {
    const wait = lineDelay(await probed(page, BLOCKED_INSERT, false));
    expect(wait, "the box and the line both showed").not.toBeNull();
    expect(wait, "the probe before the fix reads the box late").toBeLessThan(LOADING_LINE_MS - 50);
  });

  test("US-QS-32 a quiet line that shows at once stays under the 950 ms of the check (issue 3263)", async ({
    page,
  }) => {
    const wait = lineDelay(await probed(page, AT_ONCE, true));
    expect(wait, "the box and the line both showed").not.toBeNull();
    expect(wait, "the line is not quiet").toBeLessThan(LOADING_LINE_MS - 50);
  });

  test("US-QS-32 a box that mounts in a detached node is noted when the node joins the document (a sheet, issue 3263)", async ({
    page,
  }) => {
    await page.addInitScript(insertProbe);
    await page.addInitScript(loadProbe, "main");
    await open(
      page,
      `${PAGE}
      const wrap = document.createElement("div");
      const box = document.createElement("div");
      box.setAttribute("data-skeleton-line", "");
      wrap.appendChild(box);
      setTimeout(() => {
        window.__joined = performance.now();
        const end = performance.now() + ${BLOCK_MS};
        document.querySelector("main").appendChild(wrap);
        while (performance.now() < end) {}
      }, 300);
    </script>`,
    );
    await page.waitForFunction(
      () => (window as unknown as { __joined?: number }).__joined !== undefined,
    );
    const times = await page.evaluate(() => {
      const w = window as unknown as { __joined: number; __boxAt: WeakMap<Element, number> };
      const box = document.querySelector("[data-skeleton-line]") as Element;
      return { joined: w.__joined, noted: w.__boxAt.get(box) ?? -1 };
    });
    expect(times.noted, "the box is noted when it joins the document").toBeGreaterThanOrEqual(0);
    expect(times.noted - times.joined, "not at the end of the task, after the block").toBeLessThan(
      BLOCK_MS / 2,
    );
  });
}
