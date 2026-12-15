import type { Meta, StoryObj } from "@storybook/react-vite";
import { FramedDeck, NAMES_33, NAMES_47 } from "./deck-fit.frame";
import { judgeResultLine } from "./deck-fit.play";

// The result line of the Entdecken deck in the frame of the phone, 360 x 640 px (US-ENT-04, US-QS-15, F-0231): after "Wünschen" the
// line stands between the card and the row of decision buttons, with a "Rückgängig" of 44 px that neither the card nor the row
// covers, and the frame does not scroll at the normal text size. The play measures the real boxes, so the browser run
// (`make sb-test`, the conformance) judges it; jsdom has no layout and the play returns before its first measure.
const meta = {
  title: "discover/DeckView/DeckFit",
  component: FramedDeck,
} satisfies Meta<typeof FramedDeck>;

export default meta;
type Story = StoryObj<typeof meta>;

// At the normal text size: the line takes the room that was reserved for it, so the frame still does not scroll.
export const ResultLineAtNormalText: Story = {
  render: () => <FramedDeck />,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "normal"),
};

// At 200 % text (set before the deck mounts): the line follows the card in the flow and its button is not covered.
export const ResultLineAtLargeText: Story = {
  render: () => <FramedDeck />,
  beforeEach: () => {
    const root = document.documentElement;
    root.style.setProperty("font-size", "200%", "important");
    return () => root.style.removeProperty("font-size");
  },
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "large"),
};

// Long German names (33 to 48 characters, issue 2769 item 3, SG-FEED-05): the result line wraps to a second line, and the decision
// row neither moves when the line comes and goes nor lies closer than 8 px to the hit area of "Rückgängig" (SG-TOUCH-01). The two
// phone widths of the design check are 360 x 640 px and 393 x 852 px; the play fails when the window has another width.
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
  render: () => <FramedDeck names={NAMES_33} />,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "normal", { width: 360 }),
};

export const LongNames47At360: Story = {
  render: () => <FramedDeck names={NAMES_47} />,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "normal", { width: 360 }),
};

export const LongNames33At393: Story = {
  ...LARGE_PHONE,
  render: () => <FramedDeck names={NAMES_33} />,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "normal", { width: 393 }),
};

export const LongNames47At393: Story = {
  ...LARGE_PHONE,
  render: () => <FramedDeck names={NAMES_47} />,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "normal", { width: 393 }),
};

// At 200 % text the row is pinned above the tab bar (owner decision 2026-12-04): the play checks that it does not move with the result.
export const LongNames47AtLargeText360: Story = {
  render: () => <FramedDeck names={NAMES_47} />,
  beforeEach: largeText,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "large", { width: 360 }),
};

export const LongNames47AtLargeText393: Story = {
  ...LARGE_PHONE,
  render: () => <FramedDeck names={NAMES_47} />,
  beforeEach: largeText,
  play: async ({ canvasElement }) => judgeResultLine(canvasElement, "large", { width: 393 }),
};
