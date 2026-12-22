import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/shared/ui/button";
import { OverCard, overCardSurface } from "./over-card";

// Catalog of the line over a card stack (US-ENT-04, US-TAU-02, SG-FEED-05): the result of the last decision stands where the
// decided card stood and takes no room.
const card = (
  <article className="overflow-hidden rounded-card border border-border bg-card p-3 text-card-foreground">
    <div className="aspect-[4/3] rounded-control bg-muted" />
    <h3 className="mt-3 text-base font-semibold">Echte Aloe</h3>
  </article>
);

const line = (name: string) => (
  <div className={`${overCardSurface} flex flex-wrap items-center justify-center gap-x-2 py-1`}>
    <span>{name} auf der Wunschliste</span>
    <Button variant="plain" size="sm">
      Rückgängig
    </Button>
  </div>
);

const meta = {
  title: "elements/OverCard",
  component: OverCard,
  args: { children: card, line: line("Echte Aloe") },
  decorators: [
    (Story) => (
      <div className="w-full max-w-sm px-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithResultLine: Story = {};

// A long name wraps inside the surface; nothing is cut and the card stays where it is.
export const LongName: Story = {
  args: { line: line("Westamerikanische Pazifik-Schwarzholzfelsenbirne") },
};

// Without a result the wrapper adds nothing.
export const WithoutLine: Story = { args: { line: null } };
