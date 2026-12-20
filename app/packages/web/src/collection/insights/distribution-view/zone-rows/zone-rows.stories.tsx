import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ZoneCount } from "@pflanzendex/core";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { ApartRows } from "./zone-rows";

// The rows set apart in the sheet "Lichtzonen" (US-LIC-05, US-QS-32, FX-41.7): the cutting light and the plants that no zone
// counts. The group stands in the sheet at 360 px (the sheet's side padding of 16 px leaves 328 px). Light and dark come from the
// theme toolbar.
const meta = {
  title: "collection/ZoneRows",
  component: ApartRows,
  decorators: [
    withRouter,
    (Story) => (
      <div className="w-[328px] bg-background">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ApartRows>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Zone 1, the cutting light, with `count` plants (the plants themselves are listed on the page behind the row). */
const cuttingLight = (count: number): ZoneCount => ({
  zone: { id: "z1", name: "Zone 1", luxCeiling: 20000, ppfd: null, sortOrder: 1, daylight: false },
  count,
  plants: [],
});

/** The lines a text takes: the distinct tops of its boxes, so a name that wraps counts more than one. */
function linesOf(element: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  return new Set(Array.from(range.getClientRects(), (box) => Math.round(box.top))).size;
}

export const Default: Story = { args: { cutting: cuttingLight(2), uncounted: 1 } };

/**
 * A count of two digits at 360 px: the name "Zone 1 · Stecklingslicht" keeps its one line (issue 1917); the title of the other row
 * may take a second line, as every title does (SG-TYPE-05). A play that measures returns without a layout (jsdom); the browser
 * run (`make sb-test`, the conformance) judges the boxes.
 */
export const CuttingLightTwoDigits: Story = {
  args: { cutting: cuttingLight(12), uncounted: 12 },
  play: ({ canvasElement }) => {
    const text = "Zone 1 · Stecklingslicht";
    const name = must(
      Array.from(canvasElement.querySelectorAll<HTMLElement>("span")).find(
        (span) => span.textContent === text,
      ),
      `the name "${text}"`,
    );
    if (!hasLayout(name)) return;
    check(linesOf(name) === 1, `the name "${text}" takes ${linesOf(name)} lines, one is the rule`);
  },
};
