import type { Meta, StoryObj } from "@storybook/react-vite";
import { RoundCheck } from "./round-check";

// Catalog of the round check states (TE-18, issue 2434): rest, focus, pending and in a row beside a text. Its hit area is 44 px.
const meta = {
  title: "ui/RoundCheck",
  component: RoundCheck,
  args: { "aria-label": "Ficus als gegossen eintragen" },
} satisfies Meta<typeof RoundCheck>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <div className="p-4">
      <RoundCheck {...args} />
    </div>
  ),
};

export const Focus: Story = {
  render: (args) => (
    <div className="p-4">
      <RoundCheck {...args} autoFocus />
    </div>
  ),
};

export const Pending: Story = {
  render: (args) => (
    <div className="p-4">
      <RoundCheck {...args} pending />
    </div>
  ),
};

export const InARow: Story = {
  render: (args) => (
    <div className="flex items-center gap-2 rounded-lg border border-border p-3">
      <RoundCheck {...args} />
      <div className="min-w-0 grow">
        <span className="font-semibold">Ficus</span>
        <span className="block text-sm text-muted-foreground">zuletzt vor 7 Tagen gegossen</span>
      </div>
    </div>
  ),
};
