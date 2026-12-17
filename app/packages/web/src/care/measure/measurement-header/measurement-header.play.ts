import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { boxOf, settle } from "@/shared/testing/story-frame/table-measure";

// What the play of the fact line judges (US-QS-32, SG-FEED-05, issue 2940): the line "Letzte Messung" and the line of the link
// under it keep their place and their height with every wording of the date ("am 02.01.2026" before a save, "heute" after it),
// with and without the badge "Steckling" and with a value of any length. It reads the real layout; jsdom has none, so the play
// returns before its first measure there.

/** Sub-pixel rounding of a box is no shift. */
const TOLERANCE = 1;

/** A value line of one text line is under 1.5 times the height of the label line above it; a wrapped one is twice as high. */
const ONE_LINE = 1.5;

const height = (element: Element) => {
  const box = boxOf(element);
  return box.bottom - box.top;
};

/** The parts of one case that the play measures: the whole fact block, its label line, its value line and the link line. */
function partsOf(section: HTMLElement) {
  const name = section.dataset["factLine"] ?? "a case";
  const block = must(section.firstElementChild, `the fact line of ${name}`);
  return {
    name,
    block,
    label: must(block.querySelector("dt"), `the label line of ${name}`),
    value: must(block.querySelector("dd"), `the value line of ${name}`),
    link: must(block.querySelector("[data-slot='history-line']"), `the link line of ${name}`),
  };
}

/**
 * Every case of the frame has the shape of the first one: the fact block is as high, the link line starts at the same distance
 * below the top of the block, the value stands in one line and needs no more room than it has. A date that reads "heute" after
 * a save must not change what an old date made, and a badge must not add a line.
 */
export async function judgeFactLine(canvas: HTMLElement): Promise<void> {
  const sections = Array.from(canvas.querySelectorAll<HTMLElement>("[data-fact-line]"));
  const [first, ...others] = sections.map(partsOf);
  const reference = must(first, "a case of the fact line");
  if (!hasLayout(reference.block)) return;
  await settle();
  const linkOffset = (part: ReturnType<typeof partsOf>) =>
    boxOf(part.link).top - boxOf(part.block).top;
  for (const part of [reference, ...others]) {
    const { name, block, label, value } = part;
    check(
      height(value) < height(label) * ONE_LINE,
      `the value of ${name} stands in one line: it is ${height(value)} px high, the label ${height(label)} px`,
    );
    check(
      value.scrollWidth <= value.clientWidth + TOLERANCE &&
        block.scrollWidth <= block.clientWidth + TOLERANCE,
      `${name} needs no more room than it has: the value is ${value.scrollWidth} px wide in ${value.clientWidth} px`,
    );
  }
  for (const part of others) {
    check(
      Math.abs(height(part.block) - height(reference.block)) <= TOLERANCE,
      `the fact line of ${part.name} is ${height(part.block)} px high, that of ${reference.name} ${height(reference.block)} px`,
    );
    check(
      Math.abs(linkOffset(part) - linkOffset(reference)) <= TOLERANCE,
      `the link line of ${part.name} starts ${linkOffset(part)} px below its fact line, that of ${reference.name} ${linkOffset(reference)} px`,
    );
  }
}
