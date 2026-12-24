import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { PrintLabel } from "./print-label";

// Catalog of the printed label (US-BES-17, US-QS-15, issue 3121): its size is in millimeters and does not follow the window or
// the colour scheme. The plays measure the box in the browser.

/** A stand-in for the code: a square in the text colour of the label. */
const code = (className: string) => <span data-code className={`${className} bg-current`} />;

const meta = {
  title: "data-display/PrintLabel",
  component: PrintLabel,
  args: { format: "sheet", code, title: "Bogenhanf", subtitle: "'Laurentii'" },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PrintLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

const PX_PER_MM = 96 / 25.4;

/** The label is `width` x 37 mm and its code 30 mm square. */
const sized =
  (width: number): NonNullable<Story["play"]> =>
  ({ canvasElement }) => {
    const label = must(canvasElement.querySelector("article"), "the label");
    if (!hasLayout(label)) return;
    const near = (px: number, mm: number) => Math.abs(px - mm * PX_PER_MM) < 1;
    const box = label.getBoundingClientRect();
    check(near(box.width, width) && near(box.height, 37), `the label is ${width} x 37 mm`);
    const square = must(canvasElement.querySelector("[data-code]"), "the code");
    check(near(square.getBoundingClientRect().width, 30), "the code is 30 mm wide");
  };

export const Sheet: Story = { play: sized(70) };

export const Single: Story = { args: { format: "single" }, play: sized(62) };

/** A long name breaks into lines beside the code; a label without a second line has no empty one. */
export const LongName: Story = {
  args: { title: "Efeutute Goldene Königin mit sehr langem Namen", subtitle: null },
  play: sized(70),
};
