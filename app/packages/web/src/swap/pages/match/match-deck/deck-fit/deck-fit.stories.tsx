import type { Meta, StoryObj } from "@storybook/react-vite";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { atLargeText, FramedDeck } from "./deck-fit.frame";
import { judgeDeckFit, judgeNoSidewaysOverflow } from "./deck-fit.play";
import { judgeDeckFits, judgeRefusalFits } from "./deck-no-scroll.play";

// The card of the match deck in the frame of a phone (US-QS-15, US-TAU-01, SG-TYPE-04, issues 2637, 3316): with the bars of the app
// and two long names the page does not scroll, before and after an answer, also with the gesture note and with the refusal card;
// at 200 % text the card keeps the height of its content and the page scrolls. The plays measure the real boxes, so the browser
// run (`make sb-test`, the conformance) judges them; jsdom has no layout and a play returns before its first measure. The frame
// of a story has the width itself (`width`), because the conformance opens every story in a window of 360 x 640 px; the viewport
// of a story shows it at its size in the catalog and in the browser test run.
const meta = {
  title: "swap/MatchDeck/DeckFit",
  component: FramedDeck,
  decorators: [withRouter],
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

/** The deck of the fit stories: the highest card front between the bars of the app, every answer saved. */
const fits = { longest: true, app: true, answers: true, width: 360 };

// At the normal text size: the card is as high as its content and the decision row stands 24 px below it.
export const CardFillsFrame: Story = {
  render: () => <FramedDeck />,
  play: async ({ canvasElement }) => judgeDeckFit(canvasElement, "normal"),
};

// At 200 % text (set before the deck mounts; the deck follows it a few frames later, and the play waits for that, issue 2637): the
// card is as high as its content and the buttons follow it below.
export const CardKeepsContentAtLargeText: Story = {
  render: () => <FramedDeck />,
  beforeEach: atLargeText,
  play: async ({ canvasElement }) => judgeDeckFit(canvasElement, "large"),
};

// At 200 % text with a name of one long word (issue 2637, F-0283): the word breaks inside the card, nothing sticks out of it and the
// page does not scroll sideways.
export const LongNameStaysInCardAtLargeText: Story = {
  render: () => <FramedDeck long />,
  beforeEach: atLargeText,
  play: async ({ canvasElement }) => judgeNoSidewaysOverflow(canvasElement),
};

// The last card of a round (issue 3072): the same row, 24 px under the card.
export const LastCardRowUnderCard: Story = {
  render: () => <FramedDeck single />,
  play: async ({ canvasElement }) => judgeDeckFit(canvasElement, "normal"),
};

export const FitsAt360x640: Story = {
  args: fits,
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const FitsAt360x800: Story = {
  ...phone(360, 800),
  args: fits,
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const FitsAt390x844: Story = {
  ...phone(390, 844),
  args: { ...fits, width: 390 },
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const FitsAt412x915: Story = {
  ...phone(412, 915),
  args: { ...fits, width: 412 },
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const WithGestureNoteAt360x640: Story = {
  args: { ...fits, note: true },
  play: async ({ canvasElement, args }) => judgeDeckFits(canvasElement, args),
};

export const WithRefusalCardAt360x640: Story = {
  args: { longest: true, app: true, refuse: true, width: 360 },
  play: async ({ canvasElement, args }) => judgeRefusalFits(canvasElement, args),
};
