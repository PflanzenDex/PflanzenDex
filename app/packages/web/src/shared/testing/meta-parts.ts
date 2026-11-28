// Test helper (US-QS-15, SG-TYPE-05): the parts of a meta line, and the check that each one is a box of its own. jsdom has no
// layout, so a test reads the structure `metaParts` makes: one inline box as wide as its text for each " · " part, which breaks
// between the parts and never inside one at 360 px.
import { expect } from "vitest";
import { plain } from "./plain-text";

/** The classes of one part (`PART` in `row-parts.meta.tsx`): a box as wide as its text, never wider than the column. */
const BOX = ["inline-block", "max-w-full", "align-top"];

/**
 * Checks that the line under `root` is split into the `parts` (the text of each one, or a pattern where the time zone of the machine shows, a dot at its end, the no-break space
 * read as a space) and that each part is such a box. With `line` it also checks the text of the whole line, which keeps the
 * order of the line before the split (WCAG 2.5.3). It returns the boxes.
 */
export function expectWholeParts(
  root: ParentNode,
  parts: (string | RegExp)[],
  line?: string,
): HTMLElement[] {
  const boxes = Array.from(root.querySelectorAll<HTMLElement>("[data-meta-part]"));
  expect(boxes.map((box) => plain(box.textContent))).toEqual(
    parts.map((part) => (typeof part === "string" ? part : expect.stringMatching(part))),
  );
  for (const box of boxes) expect(box.className.split(" ")).toEqual(expect.arrayContaining(BOX));
  if (line !== undefined) expect(plain(boxes[0]?.parentElement?.textContent)).toBe(line);
  return boxes;
}

/**
 * A `getByText` matcher for a line that `metaParts` split: no element holds the text of the line as its own text any more, so
 * the line is the element whose children are the parts and whose text, read as a keeper reads it, is `text`.
 */
export const metaLine = (text: string) => (_: string, el: Element | null) =>
  !!el?.querySelector(":scope > [data-meta-part]") && plain(el.textContent) === text;
