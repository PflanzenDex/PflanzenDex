import type { Meta, StoryObj } from "@storybook/react-vite";
import { FramedDeck, NAMES_33, NAMES_47, serveDeck } from "./deck-fit.frame";
import { judgeResultLine, judgeShortWindow } from "./deck-fit.play";

// The result line of the Entdecken stack in the frame of the phone, 360 x 640 px (US-ENT-04, US-QS-15, F-0231, issue 3072): after
// "Wünschen" the line lies over the top of the card, with a "Rückgängig" of 44 px that nothing covers, the decision row stays 113 px
// high and 24 px under the card, and the frame does not scroll at the normal text size. The play measures the real boxes, so the
// browser run (`make sb-test`, the conformance) judges it; jsdom has no layout and the play returns before its first measure.
const meta = {
  title: "discover/DeckView/DeckFit",
  component: FramedDeck,
  beforeEach: ({ args }) => serveDeck(args.names, args.longest),
} satisfies Meta<typeof FramedDeck>;

export default meta;
type Story = StoryObj<typeof meta>;

// At the normal text size: the line takes no room, so the frame does not scroll and nothing moves.
export const ResultLineAtNormalText: Story = {
  render: () => <FramedDeck />,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "normal"),
};

// At 200 % text (set before the deck mounts): the line lies over the card and its button is not covered.
export const ResultLineAtLargeText: Story = {
  render: () => <FramedDeck />,
  beforeEach: () => {
    const root = document.documentElement;
    root.style.setProperty("font-size", "200%", "important");
    return () => root.style.removeProperty("font-size");
  },
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "large"),
};

// A short phone window, 360 x 640 px (US-QS-15, issue 3072): the picture is lower, so both names, one of them on two lines, and two
// rows of chips stand above the pinned decision row without a scroll.
export const ShortWindowLongestCard: Story = {
  args: { names: NAMES_47, longest: true, app: true },
  play: async ({ canvasElement }) => judgeShortWindow(canvasElement),
};

// Long German names (33 to 48 characters, issue 2769 item 3, SG-FEED-05): the result line wraps to a second or third line, the
// decision row does not move when the line comes and goes, and the line covers no control of the card (issue 3072).
// The two phone widths of the design check are 360 x 640 px and 393 x 852 px. The frame of the story has the width itself (`width`),
// because the conformance opens every story in a window of 360 px and does not apply the viewport of a story; the viewport below
// only shows the story at its width in the catalog and in the browser test run, and the play fails when the frame has another width.
const LARGE_PHONE = {
  parameters: {
    viewport: {
      options: {
        phoneLarge: {
          name: "Phone 393x852",
          styles: { width: "393px", height: "852px" },
          type: "mobile",
        },
      },
    },
  },
  globals: { viewport: { value: "phoneLarge", isRotated: false } },
} satisfies Story;

const largeText = () => {
  const root = document.documentElement;
  root.style.setProperty("font-size", "200%", "important");
  return () => root.style.removeProperty("font-size");
};

export const LongNames33At360: Story = {
  args: { names: NAMES_33, width: 360 },
  play: async ({ canvasElement, args }) => judgeResultLine(canvasElement, "normal", args),
};

export const LongNames47At360: Story = {
  args: { names: NAMES_47, width: 360 },
  play: async ({ canvasElement, args }) => judgeResultLine(canvasElement, "normal", args),
};

export const LongNames33At393: Story = {
  ...LARGE_PHONE,
  args: { names: NAMES_33, width: 393 },
  play: async ({ canvasElement, args }) => judgeResultLine(canvasElement, "normal", args),
};

export const LongNames47At393: Story = {
  ...LARGE_PHONE,
  args: { names: NAMES_47, width: 393 },
  play: async ({ canvasElement, args }) => judgeResultLine(canvasElement, "normal", args),
};

// At 200 % text the row is pinned above the tab bar (owner decision 2026-12-04): the play checks that it does not move with the result.
export const LongNames47AtLargeText360: Story = {
  args: { names: NAMES_47, width: 360 },
  beforeEach: largeText,
  play: async ({ canvasElement, args }) => judgeResultLine(canvasElement, "large", args),
};

export const LongNames47AtLargeText393: Story = {
  ...LARGE_PHONE,
  args: { names: NAMES_47, width: 393 },
  beforeEach: largeText,
  play: async ({ canvasElement, args }) => judgeResultLine(canvasElement, "large", args),
};
