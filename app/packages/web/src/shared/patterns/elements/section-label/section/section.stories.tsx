import type { Meta, StoryObj } from "@storybook/react-vite";
import { checkColumn } from "@/shared/patterns/layout/distance.play";
import { must } from "@/shared/testing/story-frame/story-play";
import { Section } from "./section";

// Catalog of the section (US-QS-15, SG-HEAD-03, SG-SHAPE-07, issue 3121): a heading and content that is not a list, 8 px
// apart. The play measures the distance in the browser.
const meta = {
  title: "layout/Section",
  component: Section,
  args: { label: "Standort", children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Section>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    children: <p className="m-0 rounded-card bg-card p-3">Fensterbank Süd</p>,
  },
  play: ({ canvasElement }) => {
    const heading = must(canvasElement.querySelector("h2"), "the heading");
    const content = must(heading.nextElementSibling, "the content");
    checkColumn([heading, content], 8, "the heading and the content");
  },
};
