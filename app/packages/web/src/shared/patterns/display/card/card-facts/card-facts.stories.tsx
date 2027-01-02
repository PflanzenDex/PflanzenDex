import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, must } from "@/shared/testing/story-frame/story-play";
import { CardFacts } from "./card-facts";

// Catalog of the two facts of a card front (US-QS-32). Light and dark come from the theme
// toolbar. The stars are lucide icons (SG-ICON-01), filled up to the level.
const meta = {
  title: "data-display/CardFacts",
  component: CardFacts,
  args: { lightZone: 2, difficulty: 2 },
  decorators: [
    (Story) => (
      <div className="w-[320px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CardFacts>;

export default meta;
type Story = StoryObj<typeof meta>;

// "Lichtzone 2" and two of three stars with "Mittel": the two facts, in this order, and no more.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const facts = Array.from(canvasElement.querySelectorAll("li"), (li) => li.textContent);
    check(facts.length === 2, "a card shows at most two facts");
    check(facts[0] === "Lichtzone 2", "the light zone comes first");
    check(must(facts[1], "the difficulty").includes("Mittel"), "the difficulty names its word");
    const filled = canvasElement.querySelectorAll('svg.lucide-star[fill="currentColor"]');
    check(filled.length === 2, "two of the three stars are filled");
  },
};

export const Easy: Story = { args: { lightZone: 3, difficulty: 1 } };

export const Hard: Story = { args: { lightZone: 4, difficulty: 3 } };

// An unknown value says "unbekannt" and shows no star and no number (P-08). Both unknown facts are one chip.
export const Unknown: Story = {
  args: { lightZone: null, difficulty: null },
  play: async ({ canvasElement }) => {
    const facts = Array.from(canvasElement.querySelectorAll("li"), (li) => li.textContent);
    check(facts.length === 1, "both unknown facts are one chip");
    check(facts[0] === "Lichtzone und Schwierigkeit unbekannt", "the chip names both facts");
    check(
      canvasElement.querySelector("svg.lucide-star") === null,
      "an unknown value shows no star",
    );
  },
};

// The chip wraps inside a narrow card instead of widening it (SG-TYPE-04).
export const NarrowWraps: Story = {
  args: { lightZone: null, difficulty: null },
  decorators: [
    (Story) => (
      <div className="w-[200px] p-4">
        <Story />
      </div>
    ),
  ],
};
