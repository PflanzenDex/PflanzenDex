import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { SammlungHeader } from "./sammlung-header";

// Catalog of the title area of the destination "Sammlung" (US-QS-14, US-QS-32): the title and the switch between the views.
const meta = {
  title: "shared/SammlungHeader",
  component: SammlungHeader,
  args: {
    view: "plants",
    options: [
      { value: "plants", label: "Pflanzen" },
      { value: "species", label: "Arten" },
    ],
    onChoose: () => undefined,
  },
} satisfies Meta<typeof SammlungHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plants: Story = {};
export const Species: Story = { args: { view: "species" } };

export const Interactive: Story = {
  render: (args) => {
    const [view, setView] = useState(args.view);
    return <SammlungHeader {...args} view={view} onChoose={setView} />;
  },
};
