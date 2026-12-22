import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { hasLayout, waitUntil } from "@/shared/testing/story-frame/story-play";
import { SegmentedControl } from "./segmented-control";

// Catalog of the segmented control (US-QS-14): two choices, three choices, focus. Every segment is a 44 px target.
const meta = {
  title: "shared/SegmentedControl",
  component: SegmentedControl,
  args: { label: "Ansicht", value: "plants", options: [], onChange: () => undefined },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

function Demo(props: {
  options: { value: string; label: string; shortLabel?: string }[];
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState(props.options[0]?.value ?? "");
  return (
    <div className="p-4">
      <SegmentedControl label="Ansicht" options={props.options} value={value} onChange={setValue} />
    </div>
  );
}

const TWO = [
  { value: "plants", label: "Pflanzen" },
  { value: "species", label: "Arten" },
];

export const TwoChoices: Story = { render: () => <Demo options={TWO} /> };

export const ThreeChoices: Story = {
  render: () => <Demo options={[...TWO, { value: "wishes", label: "Wunschliste" }]} />,
};

// The four views of the Sammlung switch (US-QS-32, issue 1858): one row at normal text on a phone, a 2 x 2 grid at 200 %.
export const FourChoices: Story = {
  render: () => (
    <Demo
      options={[
        ...TWO,
        { value: "wishes", label: "Wünsche" },
        { value: "equipment", label: "Geräte" },
      ]}
    />
  ),
};

// Counted labels that do not fit their columns lose the count, before the row would stack (SG-CTRL-01, issue 3074): the
// wishes of the equipment at 360 px.
export const CountedLabels: Story = {
  render: () => (
    <Demo
      options={[
        { value: "open", label: "Offen (128)", shortLabel: "Offen" },
        { value: "bought", label: "Gekauft (128)", shortLabel: "Gekauft" },
        { value: "discarded", label: "Verworfen (128)", shortLabel: "Verworfen" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const group = canvasElement.querySelector<HTMLElement>('[role="group"]');
    if (!group || !hasLayout(group)) return;
    await waitUntil(
      () => group.querySelector("button > [aria-hidden]") !== null,
      "the segments drop their count",
    );
    if (group.hasAttribute("data-stacked")) throw new Error("play: the segments must not stack");
  },
};

export const Focus: Story = {
  render: () => (
    <div className="p-4">
      <SegmentedControl label="Ansicht" options={TWO} value="species" onChange={() => undefined} />
    </div>
  ),
  play: ({ canvasElement }) => {
    canvasElement.querySelector<HTMLInputElement>("input:checked")?.focus();
  },
};
