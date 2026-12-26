import type { Meta, StoryObj } from "@storybook/react-vite";
import { RoundCheck } from "@/shared/ui/round-check";
import { SwipeRow } from "./swipe-row";

// Catalog of the swipe row (US-QS-18, issue 2434): on a touch screen drag the row towards its trailing edge past 40 % of its
// width; the round check in the row is the way without a gesture (SG-TOUCH-03). The row follows the finger, a mark shows
// behind it, and nothing moves under reduced motion.
const meta = {
  title: "elements/SwipeRow",
  component: SwipeRow,
  args: {
    onSwipe: () => undefined,
    className: "rounded-lg",
    rowClassName: "flex items-center gap-2 rounded-lg border border-border p-3",
    children: (
      <>
        <RoundCheck aria-label="Ficus als gegossen eintragen" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">Ficus</span>
          <span className="block text-sm text-muted-foreground">zuletzt vor 7 Tagen gegossen</span>
        </span>
      </>
    ),
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-sm p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SwipeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Disabled: Story = { args: { disabled: true } };

export const WithLongPress: Story = { args: { onLongPress: () => undefined } };
