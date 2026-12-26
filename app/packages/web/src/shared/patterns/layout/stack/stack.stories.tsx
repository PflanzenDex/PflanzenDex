import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { blocksOf, checkColumn } from "../distance.play";
import { Stack } from "./stack";

// Catalog of the stack (US-QS-15, SG-SHAPE-07, SG-FORM-01, issue 3121): 12 px between the parts of a group and the fields of a
// form, 8 px when dense, 16 px in a state that fills a page. The plays measure the distances in the browser.
const meta = {
  title: "layout/Stack",
  component: Stack,
  args: { children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Stack>;

export default meta;
type Story = StoryObj<typeof meta>;

const parts = ["Name", "Standort", "Lichtzone"].map((name) => (
  <p key={name} data-block className="m-0 rounded-card bg-card p-3">
    {name}
  </p>
));

export const Default: Story = {
  args: { children: parts },
  play: ({ canvasElement }) => checkColumn(blocksOf(canvasElement), 12, "the parts"),
};

export const Dense: Story = {
  args: { dense: true, children: parts },
  play: ({ canvasElement }) => checkColumn(blocksOf(canvasElement), 8, "the parts"),
};

/** The parts of a state that fills a page are 16 px apart (SG-STATE-09). */
export const PageState: Story = {
  args: { state: true, children: parts },
  play: ({ canvasElement }) => checkColumn(blocksOf(canvasElement), 16, "the parts"),
};

const rows = ["Name", "Standort", "Lichtzone"].map((name) => (
  <li key={name} data-block className="rounded-card bg-card p-3">
    {name}
  </li>
));

/** A list takes no margin, padding or marker of the browser, and has a name. */
export const List: Story = {
  args: { as: "ul", label: "Angaben", children: rows },
  play: ({ canvasElement }) => {
    const blocks = blocksOf(canvasElement);
    checkColumn(blocks, 12, "the rows");
    const list = must(canvasElement.querySelector("ul"), "the list");
    if (!hasLayout(list)) return;
    const first = must(blocks[0], "the first row").getBoundingClientRect();
    check(
      Math.round(first.left - list.getBoundingClientRect().left) === 0,
      "the rows start at the left edge of the list",
    );
  },
};

/** The parts keep their own width and stand in the middle (`align`). */
export const Centred: Story = {
  args: { align: "center", children: parts },
  play: ({ canvasElement }) => {
    const blocks = blocksOf(canvasElement);
    checkColumn(blocks, 12, "the parts");
    const first = must(blocks[0], "the first part");
    if (!hasLayout(first)) return;
    const box = first.getBoundingClientRect();
    const column = must(first.parentElement, "the stack").getBoundingClientRect();
    check(box.width < column.width, "a part keeps its own width");
    check(
      Math.abs(box.left - column.left - (column.right - box.right)) <= 1,
      "a part stands in the middle",
    );
  },
};

/** In a flex column of a set height the stack takes all of it (`fill`). */
export const Filling: Story = {
  args: { fill: true, children: parts },
  render: (args) => (
    <div className="flex h-[400px] flex-col">
      <Stack {...args} />
    </div>
  ),
  play: ({ canvasElement }) => {
    const stack = must(blocksOf(canvasElement)[0]?.parentElement, "the stack");
    if (!hasLayout(stack)) return;
    check(
      Math.round(stack.getBoundingClientRect().height) === 400,
      "the stack takes the whole height",
    );
  },
};
