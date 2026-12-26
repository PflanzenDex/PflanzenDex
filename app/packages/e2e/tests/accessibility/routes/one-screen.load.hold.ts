import type { BrowserContext, Page } from "@playwright/test";
import { SLOW_4G } from "./one-screen.load.cases";
import { SKELETON } from "./one-screen.load.snapshot";

// The quiet time of the settle (the session-window gap of the layout-shift score) and the cap of one load.
const QUIET_MS = 1000;
const CAP_MS = 30_000;
const POLL_MS = 100;
// LOAD_TRACE=1 prints the steps of a held load with their time, to see where a slow run waits.
export const trace = (name: string, step: string): void => {
  if (process.env["LOAD_TRACE"])
    console.log(`load ${name} ${new Date().toISOString().slice(11, 23)} ${step}`);
};

// Runs in every document before the app: notes when the first dialog (a sheet) is in the document, on the page clock.
export function sheetProbe() {
  const w = window as unknown as { __sheetAt?: number };
  new MutationObserver(() => {
    if (w.__sheetAt === undefined && document.querySelector('[role="dialog"]'))
      w.__sheetAt = performance.now();
  }).observe(document, { childList: true, subtree: true });
}

// Runs in every document before the app and before loadProbe: notes the time of each skeleton box when it joins the document, on the
// page clock (issue 3263). The observer of loadProbe reads the time only after the task of the insert, and React can start the timer
// of the quiet line inside that task. A subtree that mounts detached (a sheet's body) is noted when it joins; innerHTML is the observer's.
export function insertProbe() {
  const boxAt = new WeakMap<Element, number>();
  (window as unknown as { __boxAt?: WeakMap<Element, number> }).__boxAt = boxAt;
  const note = (node: Node) => {
    if (!(node instanceof Element) || !node.isConnected) return;
    const now = performance.now();
    for (const box of [node, ...node.querySelectorAll("[data-skeleton-line]")])
      if (box.matches("[data-skeleton-line]") && !boxAt.has(box)) boxAt.set(box, now);
  };
  const { appendChild, insertBefore } = Node.prototype;
  Node.prototype.appendChild = function <T extends Node>(this: Node, child: T): T {
    const result = appendChild.call(this, child) as T;
    note(child);
    return result;
  };
  Node.prototype.insertBefore = function <T extends Node>(
    this: Node,
    child: T,
    ref: Node | null,
  ): T {
    const result = insertBefore.call(this, child, ref) as T;
    note(child);
    return result;
  };
}

// Runs in every document before the app: notes when the skeleton of the view first stood in the document (`root` is the dialog of a
// sheet or the `main` of a page), when the box of its quiet line mounted and when the line came, on the page clock. The time is
// read from the page, so a slow sampling by the test does not decide whether the line came after 1 s.
export function loadProbe(root: string) {
  const at: { skeleton?: number; box?: number; line?: number } = {};
  (window as unknown as { __loadAt?: typeof at }).__loadAt = at;
  const boxAt =
    (window as unknown as { __boxAt?: WeakMap<Element, number> }).__boxAt ??
    new WeakMap<Element, number>();
  const log: unknown[] = [];
  (window as unknown as { __loadLog?: unknown[] }).__loadLog = log;
  const chain = (el: Element | null) => {
    const parts: string[] = [];
    for (let n = el; n && parts.length < 8; n = n.parentElement)
      parts.push(
        `${n.tagName.toLowerCase()}${n.getAttribute("role") ? `[${n.getAttribute("role")}]` : ""}`,
      );
    return parts.join("<");
  };
  const first = new Set<string>();
  new MutationObserver(() => {
    const now = performance.now();
    for (const [name, selector] of [
      ["dialog", '[role="dialog"]'],
      ["anyBox", "[data-skeleton-line]"],
      ["anyLine", "[data-loading-line]"],
    ] as const) {
      const found = document.querySelector(selector);
      if (found && !first.has(name)) {
        first.add(name);
        log.push({ t: Math.round(now), name, chain: chain(found) });
      }
    }
    if (at.skeleton === undefined && document.querySelector(`${root} [role=status] .animate-pulse`))
      at.skeleton = now;
    for (const box of document.querySelectorAll(`${root} [data-skeleton-line]`))
      if (!boxAt.has(box)) boxAt.set(box, now);
    const line = document.querySelector(`${root} [data-loading-line]`);
    if (at.line === undefined && line) {
      at.line = now;
      const box = boxAt.get(line.closest("[data-skeleton-line]") ?? line);
      if (box !== undefined) at.box = box;
    }
  }).observe(document, { childList: true, subtree: true });
}

// Runs in every document before the app: the layout shifts with the boxes that moved and whether they are in a dialog, to see what
// moved (the probe of the layout-shift check keeps only the names).
export function shiftDetailProbe() {
  const log: unknown[] = [];
  (window as unknown as { __shiftDetail?: unknown[] }).__shiftDetail = log;
  const rect = (r: DOMRectReadOnly) => [r.x, r.y, r.width, r.height].map(Math.round);
  type Entry = {
    startTime: number;
    value: number;
    hadRecentInput: boolean;
    sources?: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[];
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as unknown as Entry[])
      log.push({
        t: Math.round(e.startTime),
        value: e.value,
        recent: e.hadRecentInput,
        sources: (e.sources ?? []).map((s) => ({
          node: s.node instanceof Element ? s.node.tagName.toLowerCase() : "",
          class: s.node instanceof Element ? (s.node.getAttribute("class") ?? "").slice(0, 80) : "",
          inDialog: s.node instanceof Element && s.node.closest('[role="dialog"]') !== null,
          from: rect(s.previousRect),
          to: rect(s.currentRect),
        })),
      });
  }).observe({ type: "layout-shift", buffered: true });
}

export interface Hold {
  /** Reads held so far. */
  count: () => number;
  /** Starts holding the reads that match (before this every read passes). */
  arm: () => void;
  release: () => void;
}

// Every GET passes at once but the held ones, which wait for `release`; every write aborts, as in the one-screen project.
// `answer` replaces the body of a held read once it is let through (data that the demo seed does not record).
export async function holdReads(
  context: BrowserContext,
  api: string,
  held: RegExp,
  answer?: (body: object) => object,
): Promise<Hold> {
  let armed = false;
  let count = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((done) => (release = done));
  await context.route(`${api}/**`, async (route) => {
    const request = route.request();
    if (request.method() !== "GET") return route.abort();
    if (armed && held.test(new URL(request.url()).pathname)) {
      count++;
      await gate;
      if (answer) {
        const response = await route.fetch();
        const json = answer((await response.json()) as object);
        return route.fulfill({ response, json }).catch(() => undefined);
      }
    }
    return route.continue().catch(() => undefined);
  });
  return {
    count: () => count,
    arm: () => (armed = true),
    release,
  };
}

export async function throttle(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", SLOW_4G);
}

// Quiet: no new layout shift for QUIET_MS and no skeleton in the view. A load that does not settle fails by name.
export async function settleLoad(page: Page, name: string): Promise<void> {
  const start = Date.now();
  let seen = -1;
  let last = Date.now();
  for (;;) {
    const state = await page.evaluate(
      (skeleton) => ({
        count: ((window as unknown as { __shifts?: unknown[] }).__shifts ?? []).length,
        skeleton: document.querySelectorAll(skeleton).length,
      }),
      SKELETON,
    );
    if (state.count !== seen) {
      seen = state.count;
      last = Date.now();
    }
    if (state.skeleton === 0 && Date.now() - last >= QUIET_MS) return;
    if (Date.now() - start > CAP_MS)
      throw new Error(`${name}: not settled after ${CAP_MS / 1000} s (${state.skeleton} skeleton)`);
    await page.waitForTimeout(POLL_MS);
  }
}
