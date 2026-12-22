import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";

/**
 * The distances of the layout parts in the browser (US-QS-15, SG-SHAPE-07, SG-FORM-01, issue 3121): a play marks the blocks
 * of its story with `data-block` and reads the free space between their boxes. In jsdom there is no layout, so a check
 * passes there and the browser run judges the boxes.
 */

/** The marked blocks of a story in page order. */
export function blocksOf(canvas: HTMLElement): HTMLElement[] {
  const blocks = Array.from(canvas.querySelectorAll<HTMLElement>("[data-block]"));
  check(blocks.length > 1, "the story marks two blocks or more with data-block");
  return blocks;
}

/** The free space below `upper` to the top of `lower`, in px. */
export function spaceBelow(upper: Element, lower: Element): number {
  return Math.round(lower.getBoundingClientRect().top - upper.getBoundingClientRect().bottom);
}

/** Each block of a column stands `px` below the one before it; `what` names the blocks. */
export function checkColumn(blocks: readonly Element[], px: number, what: string): void {
  const first = must(blocks[0], what);
  if (!hasLayout(first)) return;
  blocks.slice(1).forEach((block, index) => {
    const space = spaceBelow(must(blocks[index], what), block);
    check(space === px, `${what} are ${space} px apart, not ${px} px`);
  });
}

/** The blocks of a wrapping row are `px` apart beside each other and between their lines; `what` names them. */
export function checkRows(blocks: readonly Element[], px: number, what: string): void {
  const first = must(blocks[0], what);
  if (!hasLayout(first)) return;
  const boxes = blocks.map((block) => block.getBoundingClientRect());
  let lines = 1;
  boxes.slice(1).forEach((box, index) => {
    const before = must(boxes[index], what);
    if (box.top < before.bottom) {
      const beside = Math.round(box.left - before.right);
      check(beside === px, `${what} are ${beside} px apart beside each other, not ${px} px`);
      return;
    }
    lines += 1;
    const below = Math.round(box.top - before.bottom);
    check(below === px, `the lines of ${what} are ${below} px apart, not ${px} px`);
  });
  check(lines > 1, `${what} wrap to a second line`);
}
