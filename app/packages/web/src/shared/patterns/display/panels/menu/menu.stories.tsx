import type { Meta, StoryObj } from "@storybook/react-vite";
import { Menu } from "./menu";

// Catalog of Menu (TE-18, US-QS-07). Light and dark come from the theme toolbar. Open with Enter, Space or ArrowDown;
// move with the arrow keys, Home and End; Escape closes and returns focus to the trigger.
const meta = {
  title: "data-display/Menu",
  component: Menu,
  args: {
    label: "Weitere Aktionen",
    items: [
      { label: "Umtopfen", onSelect: () => undefined },
      { label: "Bearbeiten", onSelect: () => undefined },
      { label: "Archivieren", onSelect: () => undefined, disabled: true },
      { label: "Löschen", onSelect: () => undefined, destructive: true },
    ],
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-56 w-[360px] justify-end p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Menu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const AlignedStart: Story = {
  decorators: [
    (Story) => (
      <div className="min-h-56 w-[360px] p-4">
        <Story />
      </div>
    ),
  ],
  args: { align: "start" },
};

// The menu "Ansicht" of a list (SG-HEAD-05, SG-CTRL-02): a word on the trigger, the arrangement as radios with the
// current choice checked, then a separator and the secondary lists. Open it: the focus starts on the checked entry.
export const View: Story = {
  decorators: [
    (Story) => (
      <div className="min-h-72 w-[360px] p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    label: "Ansicht",
    triggerText: "Ansicht",
    align: "start",
    items: [
      { label: "Alle", checked: false, onSelect: () => undefined },
      { label: "Nach Pflegephase", checked: true, onSelect: () => undefined },
      { label: "Nach Standort", checked: false, onSelect: () => undefined },
      { label: "Archiv", separated: true, onSelect: () => undefined },
      { label: "Standorte und Lichtzonen verwalten", onSelect: () => undefined },
    ],
  },
};
