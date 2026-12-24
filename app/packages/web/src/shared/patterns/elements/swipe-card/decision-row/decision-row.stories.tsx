import type { Meta, StoryObj } from "@storybook/react-vite";
import { DecisionRow } from "./decision-row";

// Catalog of the decision row of the swipe decks (US-QS-15, US-ENT-01, US-TAU-02, SG-BTN-08): Yes on its own row, No and
// Later side by side below. The words are those of the two decks.
const nothing = () => undefined;

const meta = {
  title: "elements/DecisionRow",
  component: DecisionRow,
  args: {
    yes: { label: "Wünschen", onClick: nothing, needsNetwork: true },
    no: { label: "Kein Interesse", onClick: nothing, needsNetwork: true },
    later: { label: "Später", onClick: nothing },
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-64 w-full max-w-sm flex-col justify-end px-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DecisionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// The match deck names the plant and the friend for a screen reader.
export const MatchDeck: Story = {
  args: {
    yes: { label: "Anfragen", name: "Anfragen: Echte Aloe von Ben", onClick: nothing },
    no: { label: "Ablehnen", name: "Ablehnen: Echte Aloe von Ben", onClick: nothing },
    later: { label: "Später", name: "Später: Echte Aloe von Ben", onClick: nothing },
  },
};

// The deck is writing an answer.
export const Writing: Story = { args: { disabled: true } };

// A card that decides nothing has one button, and the row keeps its height: the summary card of "Entdecken" (US-ENT-12) and
// the refusal card of both decks (US-TAU-06).
export const OneButton: Story = {
  args: { yes: { label: "Weiter", onClick: nothing }, no: undefined, later: undefined },
};
