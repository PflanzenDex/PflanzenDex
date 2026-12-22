import type { Page } from "@playwright/test";

export const SKELETON = "[role=status] .animate-pulse";
export const LINE = "[data-loading-line]";

/** What the page looked like at one moment of the held load. */
export interface Snapshot {
  at: string;
  skeletons: number;
  line: string;
  sheet: Box | null;
  title: Box | null;
  buttons: string[];
  /** The boxes of the view's elements down to depth 5 (class, top below the view, height): the shape a skeleton must copy. */
  tree: string[];
  /** The elements of a case that fills in its values in place (`LoadCase.inPlace`): their text and box, or none. */
  places: (Box & { text: string })[];
}
type Box = { x: number; y: number; width: number; height: number };

async function boxOf(page: Page, selector: string): Promise<Box | null> {
  const found = page.locator(selector).first();
  return (await found.count()) > 0 ? found.boundingBox() : null;
}

async function placesOf(page: Page, blocks: string | undefined): Promise<Snapshot["places"]> {
  if (blocks === undefined) return [];
  return page.locator(blocks).evaluateAll((all) =>
    all.map((el) => {
      const r = el.getBoundingClientRect();
      const [x, y, width, height] = [r.x, r.y, r.width, r.height].map(Math.round) as number[];
      const text = (el.textContent ?? "").trim().replace(/\s+/g, " ");
      return { x: x ?? 0, y: y ?? 0, width: width ?? 0, height: height ?? 0, text };
    }),
  );
}

export async function snapshot(
  page: Page,
  at: string,
  sheet: boolean,
  blocks?: string,
): Promise<Snapshot> {
  const root = sheet ? '[role="dialog"]' : "main";
  return {
    at,
    places: await placesOf(page, blocks),
    skeletons: await page.locator(`${root} ${SKELETON}`).count(),
    line: await page.evaluate(
      (selector) => document.querySelector(selector)?.textContent?.trim() ?? "",
      `${root} ${LINE}`,
    ),
    sheet: sheet ? await boxOf(page, root) : null,
    title: await boxOf(page, `${root} h1, ${root} h2`),
    buttons: await page
      .locator(`${root} button:visible, ${root} a:visible`)
      .evaluateAll((all) =>
        all.map((el) => (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)),
      ),
    tree: await page.evaluate((selector) => {
      // A sheet: the content below its title (the scroll region); a page: the whole `main`.
      const top =
        document.querySelector(`${selector} [data-scroll-region]`) ??
        document.querySelector(selector);
      if (!top) return [];
      const y0 = top.getBoundingClientRect().top;
      const lines: string[] = [];
      // A wrapper whose only child has its height adds no depth, so a long chain of wrappers does not hide the content.
      const walk = (el: Element, depth: number): void => {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && el.tagName !== "svg") {
          const cls = (el.getAttribute("class") ?? "").split(/\s+/).slice(0, 6).join(".");
          const words = depth >= 1 ? (el.textContent ?? "").trim().slice(0, 24) : "";
          lines.push(
            `${"  ".repeat(depth)}${el.tagName.toLowerCase()}.${cls} y=${Math.round(r.top - y0)} h=${Math.round(r.height)} w=${Math.round(r.width)} ${words}`,
          );
        }
        const only = el.children.length === 1 ? el.children[0] : undefined;
        const wrapper =
          only !== undefined &&
          Math.abs(only.getBoundingClientRect().height - r.height) < 1 &&
          depth > 0;
        if (depth < 9 && el.tagName !== "svg")
          for (const child of Array.from(el.children)) walk(child, wrapper ? depth : depth + 1);
      };
      walk(top, 0);
      return lines;
    }, root),
  };
}
