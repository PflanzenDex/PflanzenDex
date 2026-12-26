import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { blocksOf, checkColumn } from "../distance.play";
import { TextList } from "./text-list";

// Catalog of the lists with markers (US-QS-15, SG-SHAPE-07, issue 3121): one story for each kind. The plays measure the
// distance of the items and the markers in the browser.
const meta = {
  title: "layout/TextList",
  component: TextList,
  args: { kind: "bulleted", children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TextList>;

export default meta;
type Story = StoryObj<typeof meta>;

const items = ["Eine neue Familie für deine Sammlung.", "Braucht wenig Licht.", "Verwandt."].map(
  (text) => (
    <li key={text} data-block>
      {text}
    </li>
  ),
);

/** 4 px between the items, each with its marker. */
const listed =
  (marker: "disc" | "decimal"): NonNullable<Story["play"]> =>
  ({ canvasElement }) => {
    checkColumn(blocksOf(canvasElement), 4, "the items");
    const item = must(blocksOf(canvasElement)[0], "the first item");
    if (!hasLayout(item)) return;
    check(getComputedStyle(item).listStyleType === marker, `the items have a ${marker} marker`);
  };

export const Bulleted: Story = {
  args: { kind: "bulleted", children: items },
  play: listed("disc"),
};

export const Numbered: Story = {
  args: { kind: "numbered", children: items },
  play: listed("decimal"),
};
