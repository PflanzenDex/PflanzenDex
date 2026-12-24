import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { blocksOf, spaceBelow } from "../distance.play";

// The measures of the facts stories of the columns (US-QS-15, SG-SHAPE-07, issue 3121), in a file of their own.

export const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

/** A term and the value after it: under each other with 4 px in a narrow box, else 12 px beside it on its baseline. */
function checkFact(term: Element, value: Element, narrow: boolean): void {
  const left = term.getBoundingClientRect();
  const right = value.getBoundingClientRect();
  if (narrow) {
    check(spaceBelow(term, value) === 4, "a value stands 4 px under its term");
    check(Math.round(right.left - left.left) === 0, "a value starts where its term starts");
    return;
  }
  check(Math.round(right.left - left.right) === 12, "a value stands 12 px beside its term");
  check(left.top > right.top, "the smaller term sits lower, on the baseline of its value");
}

/** Term over value in a box under 24rem, two columns from 24rem; the pairs stand 12 px apart in both. */
export const factsByBoxWidth = ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const blocks = blocksOf(canvasElement);
  const list = must(canvasElement.querySelector("dl"), "the list");
  if (!hasLayout(list)) return;
  const narrow = list.getBoundingClientRect().width < 24 * remPx();
  for (let index = 0; index < blocks.length; index += 2) {
    const term = must(blocks[index], "a term");
    const value = must(blocks[index + 1], "its value");
    checkFact(term, value, narrow);
    const next = blocks[index + (narrow ? 2 : 3)];
    if (next) check(spaceBelow(value, next) === 12, "the pairs stand 12 px apart");
  }
};
