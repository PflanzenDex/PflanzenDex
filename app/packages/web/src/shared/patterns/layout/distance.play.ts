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

/** The free space between `before` and the box after it on the same line, `px`. */
function checkBeside(before: DOMRect, box: DOMRect, px: number, what: string): void {
  const beside = Math.round(box.left - before.right);
  check(beside === px, `${what} are ${beside} px apart beside each other, not ${px} px`);
}

/**
 * The blocks of a wrapping row are `px` apart beside each other and `between` apart between their lines (`px` when not
 * named); `what` names them.
 */
export function checkRows(
  blocks: readonly Element[],
  px: number,
  what: string,
  between: number = px,
): void {
  const first = must(blocks[0], what);
  if (!hasLayout(first)) return;
  const boxes = blocks.map((block) => block.getBoundingClientRect());
  let lines = 1;
  boxes.slice(1).forEach((box, index) => {
    const before = must(boxes[index], what);
    if (box.top < before.bottom) {
      checkBeside(before, box, px, what);
      return;
    }
    lines += 1;
    const below = Math.round(box.top - before.bottom);
    check(below === between, `the lines of ${what} are ${below} px apart, not ${between} px`);
  });
  check(lines > 1, `${what} wrap to a second line`);
}

/** The blocks of a row that does not wrap stand on one line, `px` apart; `what` names them. */
export function checkLine(blocks: readonly Element[], px: number, what: string): void {
  const first = must(blocks[0], what);
  if (!hasLayout(first)) return;
  const boxes = blocks.map((block) => block.getBoundingClientRect());
  boxes.slice(1).forEach((box, index) => {
    const before = must(boxes[index], what);
    check(box.top < before.bottom, `${what} stand on one line`);
    checkBeside(before, box, px, what);
  });
}

/** The first line of a grid holds `count` blocks; `what` names them. */
export function checkPerLine(blocks: readonly Element[], count: number, what: string): void {
  const first = must(blocks[0], what);
  if (!hasLayout(first)) return;
  const bottom = first.getBoundingClientRect().bottom;
  const found = blocks.filter((block) => block.getBoundingClientRect().top < bottom).length;
  check(found === count, `${what} stand ${found} to a line, not ${count}`);
}
