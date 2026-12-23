import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, must } from "@/shared/testing/story-frame/story-play";
import { blocksOf, checkLine, checkRows } from "../distance.play";
import { MetaLine } from "./meta-line";

// Catalog of the meta line (US-QS-15, SG-SHAPE-07, issue 3121): values side by side that wrap, 8 px apart beside each other
// and 4 px apart between their lines. The plays measure the distances in the browser.
const meta = {
  title: "layout/MetaLine",
  component: MetaLine,
  args: { children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MetaLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Wrapping: Story = {
  args: {
    children: [
      "Lichtzone 2",
      "zuletzt gegossen vor 3 Tagen",
      "Höhe 24 cm",
      "im Wohnzimmer am Ostfenster",
    ].map((value) => (
      <span key={value} data-block>
        {value}
      </span>
    )),
  },
  play: ({ canvasElement }) => checkRows(blocksOf(canvasElement), 8, "the values", 4),
};

/** A list of values with a name, without a margin, padding or marker of the browser. */
export const List: Story = {
  args: {
    as: "ul",
    label: "Angaben",
    children: ["3 Arten", "12 Fotos"].map((value) => (
      <li key={value} data-block>
        {value}
      </li>
    )),
  },
  play: ({ canvasElement }) => checkLine(blocksOf(canvasElement), 8, "the values"),
};

/** A title left and its count right, on one baseline. */
export const Split: Story = {
  args: {
    justify: "split",
    align: "baseline",
    children: (
      <>
        <span data-block className="text-base font-semibold">
          Sammlung
        </span>
        <span data-block className="text-sm text-muted-foreground">
          12 Arten
        </span>
      </>
    ),
  },
  play: ({ canvasElement }) => {
    const [title, count] = blocksOf(canvasElement);
    const line = must(title?.parentElement, "the line").getBoundingClientRect();
    const end = must(count, "the count").getBoundingClientRect();
    check(Math.round(line.right - end.right) === 0, "the count stands at the end");
  },
};
