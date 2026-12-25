import type { Meta, StoryObj } from "@storybook/react-vite";
import { useStaleCopy } from "@/shared/request/stale-copy";
import { StaleScope } from "./stale-line";

// The date line of a page that shows stored data (US-QS-30, SG-STATE-05). The story registers a fixed copy, as a request
// hook does while the network is down.
function Copy() {
  useStaleCopy(Date.parse("2026-10-03T12:03:00Z"));
  return <p>Inhalt der Seite</p>;
}

const meta = {
  title: "shared/StaleLine",
  component: StaleScope,
  decorators: [
    (Story) => (
      <div className="w-full max-w-sm p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StaleScope>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Above the content, naming the day and time of the oldest stored copy on screen. */
export const AboveContent: Story = { args: { children: <Copy /> } };
