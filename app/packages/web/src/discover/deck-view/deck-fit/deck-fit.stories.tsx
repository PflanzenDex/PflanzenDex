import type { Meta, StoryObj } from "@storybook/react-vite";
import { FramedDeck, LONG_SPECIES, NAMES_47, serveDeck } from "./deck-fit.frame";
import { judgeDeckFits, judgeRefusalFits } from "./deck-fit.play";

// The Entdecken stack in the frame of a phone (US-ENT-01, issue 3316): with the bars of the app and two long names the page does
// not scroll, before and after a decision, also with the gesture note and with the refusal card. The plays measure the real
// boxes, so the browser run (`make sb-test`, the conformance) judges them; jsdom has no layout and a play returns before its
// first measure. The frame of the story has the width itself (`width`), because the conformance opens every story in a window
// of 360 x 640 px; the viewport of a story shows it at its size in the catalog and in the browser test run.
const meta = {
  title: "discover/DeckView/DeckFit",
  component: FramedDeck,
  args: { names: NAMES_47, species: LONG_SPECIES, width: 360, app: true },
  beforeEach: ({ args }) => serveDeck(args),
} satisfies Meta<typeof FramedDeck>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A phone of another size than the default 360 x 640 px. */
const phone = (width: number, height: number) =>
  ({
    parameters: {
      viewport: {
        options: {
          [`phone${width}`]: {
            name: `Phone ${width}x${height}`,
            styles: { width: `${width}px`, height: `${height}px` },
            type: "mobile",
          },
        },
      },
    },
    globals: { viewport: { value: `phone${width}`, isRotated: false } },
  }) satisfies Story;

export const FitsAt360x640: Story = {
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const FitsAt360x800: Story = {
  ...phone(360, 800),
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const FitsAt390x844: Story = {
  ...phone(390, 844),
  args: { width: 390 },
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const FitsAt412x915: Story = {
  ...phone(412, 915),
  args: { width: 412 },
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

// The highest card front: a picture with its credit and two facts that are unknown.
export const LongestCardAt360x640: Story = {
  args: { longest: true },
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const WithGestureNoteAt360x640: Story = {
  args: { note: true },
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const WithRefusalCardAt360x640: Story = {
  args: { refuse: true },
  play: async ({ canvasElement, args }) => judgeRefusalFits(canvasElement, args),
};
