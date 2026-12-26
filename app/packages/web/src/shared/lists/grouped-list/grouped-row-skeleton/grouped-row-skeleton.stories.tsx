import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, hasLayout, must } from "@/shared/testing/story-frame/story-play";
import { GroupedList, GroupedRow } from "../grouped-list";
import { GroupedRowSkeleton } from "./grouped-row-skeleton";

// Catalog of the loading row (US-QS-15, US-QS-32, SG-STATE-02, issue 3121). The play measures in the browser that it is as
// high as the loaded row it stands for, so nothing moves when the content arrives.
const meta = {
  title: "lists/GroupedRowSkeleton",
  component: GroupedRowSkeleton,
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GroupedRowSkeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Rows with a title only, dense, as the two rows above the species list. */
export const PlainAndDense: Story = { args: { rows: 2, plain: true, dense: true } };

/** The skeleton above the loaded row it stands for: the same height. */
export const BesideTheRow: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <GroupedRowSkeleton />
      <GroupedList>
        <GroupedRow
          haspopup="dialog"
          expanded={false}
          title="Lichtzonen"
          meta="Am leersten: Zone 4"
        />
      </GroupedList>
    </div>
  ),
  play: ({ canvasElement }) => {
    const [skeleton, loaded] = [...canvasElement.querySelectorAll("ul")];
    const rows = [must(skeleton, "the skeleton"), must(loaded, "the loaded group")];
    if (!hasLayout(must(rows[0], "the skeleton"))) return;
    const [a, b] = rows.map((row) => row.getBoundingClientRect().height);
    check(Math.abs(Number(a) - Number(b)) <= 1, "the skeleton is as high as the loaded row");
  },
};
