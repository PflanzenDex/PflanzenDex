import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/shared/ui/button";
import { blocksOf, checkRows } from "../distance.play";
import { ControlRow } from "./control-row";

// Catalog of the control row (US-QS-15, SG-SHAPE-07, issue 3121): buttons or chips that wrap, 8 px apart beside each other
// and between their lines. The play measures the distances in the browser.
const meta = {
  title: "layout/ControlRow",
  component: ControlRow,
  args: { children: null },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ControlRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Wrapping: Story = {
  args: {
    children: ["Küche", "Wohnzimmer", "Schlafzimmer", "Badezimmer", "Arbeitszimmer"].map((room) => (
      <Button key={room} data-block type="button" variant="plain">
        {room}
      </Button>
    )),
  },
  play: ({ canvasElement }) => checkRows(blocksOf(canvasElement), 8, "the rooms"),
};
