import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { withText200 } from "@/shared/testing/story-frame/story-frame";
import { checkFocusRings } from "@/shared/testing/focus-ring/focus-ring.play";
import { GroupedList } from "../grouped-list/grouped-list";
import { CheckRow } from "./check-row";

// Catalog of the check row (US-QS-32, SG-CTRL-02, SG-TOUCH-01): the name, the meta line and the 56 px thumbnail, a check mark at the
// trailing edge of a chosen row only, in a flat group at 360 px. Light and dark come from the theme toolbar. The rows keep their
// height at 200 % text, where the name and the meta line wrap and the mark keeps its size.
const meta = {
  title: "lists/CheckRow",
  component: CheckRow,
  args: {
    title: "Birkenfeige",
    meta: "Fensterbank Ost",
    checked: false,
    onChange: () => undefined,
  },
  render: (args) => {
    const [on, setOn] = useState(args.checked);
    return (
      <GroupedList label="Pflanzen" level={3}>
        <CheckRow {...args} checked={on} onChange={() => setOn(!on)} />
        <CheckRow title="Aloe vera" meta="Regal im Flur" checked onChange={() => undefined} />
        <CheckRow
          title="Monstera deliciosa"
          meta="Ohne Platz"
          checked={false}
          onChange={() => undefined}
        />
      </GroupedList>
    );
  },
  decorators: [
    (Story) => (
      <div className="w-[360px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CheckRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unchosen: Story = {
  // The group clips its rows: the focus ring of the box, which fills its row, stays inside it (issue 2647, WCAG 2.4.7).
  play: ({ canvasElement }) => checkFocusRings(canvasElement, "input[type=checkbox]"),
};

export const Chosen: Story = { args: { checked: true } };

export const WithoutMeta: Story = { args: { meta: undefined } };

export const WithoutPicture: Story = { args: { plain: true } };

export const Refused: Story = { args: { invalid: true } };

export const Disabled: Story = { args: { disabled: true } };

export const LongName: Story = {
  args: {
    title: "Philodendron hederaceum var. oxycardium im Hängetopf",
    meta: "Fensterbank-Ostseite im Wohnzimmer neben dem Bücherregal",
    checked: true,
  },
};

export const At200Text: Story = {
  decorators: [withText200],
  args: {
    title: "Philodendron hederaceum var. oxycardium im Hängetopf",
    meta: "Fensterbank-Ostseite im Wohnzimmer",
    checked: true,
  },
};
