import type { Meta, StoryObj } from "@storybook/react-vite";
import { check } from "@/shared/testing/story-frame/story-play";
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

/** A list of short facts: no margin, padding or marker of the browser, and a name. */
export const List: Story = {
  args: {
    as: "ul",
    label: "Angaben",
    children: ["3 neue Arten", "12 Messungen", "1 Umtopfen"].map((fact) => (
      <li key={fact} data-block>
        {fact}
      </li>
    )),
  },
  play: ({ canvasElement }) => checkColumn(blocksOf(canvasElement), 4, "the facts"),
};

/** A picture and its caption in the middle: the caption stays a child of the figure and names it. */
export const Figure: Story = {
  args: {
    as: "figure",
    align: "center",
    children: (
      <>
        <div data-block aria-hidden="true" className="size-24 rounded-card bg-card" />
        <figcaption data-block className="text-sm">
          Erstes Foto
        </figcaption>
      </>
    ),
  },
  play: ({ canvasElement }) => {
    const blocks = blocksOf(canvasElement);
    checkColumn(blocks, 4, "the picture and its caption");
    check(blocks[1]?.parentElement?.tagName === "FIGURE", "the caption is a child of the figure");
  },
};
