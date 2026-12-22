import type { Meta, StoryObj } from "@storybook/react-vite";
import { blocksOf, checkColumn } from "../distance.play";
import { TextPair } from "./text-pair";

// Catalog of the text pair (US-QS-15, SG-SHAPE-07, issue 3121): the two lines of a term and its value, 4 px apart. The play
// measures the distance in the browser.
const meta = {
  title: "layout/TextPair",
  component: TextPair,
  args: { children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TextPair>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: (
      <>
        <p data-block className="m-0 text-sm text-muted-foreground">
          Zuletzt gegossen
        </p>
        <p data-block className="m-0">
          vor 3 Tagen
        </p>
      </>
    ),
  },
  play: ({ canvasElement }) => checkColumn(blocksOf(canvasElement), 4, "the lines"),
};
