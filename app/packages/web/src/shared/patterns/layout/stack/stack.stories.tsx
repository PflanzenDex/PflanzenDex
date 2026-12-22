import type { Meta, StoryObj } from "@storybook/react-vite";
import { blocksOf, checkColumn } from "../distance.play";
import { Stack } from "./stack";

// Catalog of the stack (US-QS-15, SG-SHAPE-07, SG-FORM-01, issue 3121): 12 px between the parts of a group and the fields of a
// form, 8 px when dense. The plays measure the distances in the browser.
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
