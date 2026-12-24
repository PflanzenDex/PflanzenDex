import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { PlotFrame } from "./plot-frame";

// Catalog of the plot box of a chart (US-QS-15, SG-CHART-01, SG-SHAPE-07, issue 3121): the labels of the head line, the foot
// line and the newest value stand level with what they name, in the wide layout and in the compact one of a narrow box. The
// plays measure that in the browser.
const meta = {
  title: "data-display/PlotFrame",
  component: PlotFrame,
  args: {
    label: "Höhe: 3 Messungen, 10 cm bis 14 cm",
    role: "img",
    height: 7,
    axis: { max: "14 cm", min: "0 cm" },
    newest: { text: "14 cm", level: 0, below: false },
    ends: { from: "3. Mai", to: "7. Juli" },
    note: <p className="m-0 text-sm text-muted-foreground">Bereich 10 bis 14 cm</p>,
    children: (
      <>
        <span data-drawing className="absolute inset-x-0 top-0 border-t border-border" />
        <span className="absolute inset-x-0 bottom-0 border-t border-input" />
      </>
    ),
  },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlotFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The boxes of a play: the plot box, the labels beside it and the grid around them. */
function boxesOf(canvasElement: HTMLElement) {
  const plot = must(canvasElement.querySelector("[data-drawing]")?.parentElement, "the plot box");
  const part = (selector: string) => must(canvasElement.querySelector(selector), selector);
  return {
    plot,
    max: part("[data-axis='max']"),
    zero: part("[data-axis='zero']"),
    newest: part("[data-newest]"),
  };
}

const middle = (element: Element) => {
  const box = element.getBoundingClientRect();
  return box.top + box.height / 2;
};

const level = (a: number, b: number) => Math.abs(a - b) <= 1;

export const Default: Story = {
  play: ({ canvasElement }) => {
    const { plot, max, zero, newest } = boxesOf(canvasElement);
    if (!hasLayout(plot)) return;
    const box = plot.getBoundingClientRect();
    check(level(middle(max), box.top), "the head label is centred on the head line");
    check(level(middle(zero), box.bottom), "the foot label is centred on the foot line");
    check(level(middle(newest), box.top), "the newest value is level with its point");
  },
};

/** A box narrower than 14 rem: the labels of the axis stand above and below, and the plot takes the whole width. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="w-[200px]">
        <Story />
      </div>
    ),
  ],
  play: ({ canvasElement }) => {
    const { plot, max, zero } = boxesOf(canvasElement);
    if (!hasLayout(plot)) return;
    const box = plot.getBoundingClientRect();
    check(max.getBoundingClientRect().bottom <= box.top, "the head label stands above the plot");
    check(zero.getBoundingClientRect().top >= box.bottom, "the foot label stands below the plot");
  },
};

/** One label under the plot stands in the middle, and a chart without a head line names the foot line only. */
export const OneDay: Story = {
  args: {
    axis: { min: "0 cm" },
    newest: { text: "0 cm", level: 1, below: false },
    ends: { from: "3. Mai" },
  },
};
