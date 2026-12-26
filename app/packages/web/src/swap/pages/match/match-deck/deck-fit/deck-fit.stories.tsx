import type { Meta, StoryObj } from "@storybook/react-vite";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { atLargeText, FramedDeck } from "./deck-fit.frame";
import { judgeDeckFit, judgeNoSidewaysOverflow, judgeShortWindow } from "./deck-fit.play";
import { judgeResultOverCard } from "./result-over-card.play";
import { judgeUndoError } from "./undo-error.play";

// The card of the match deck in the frame of the phone, 360 x 640 px (US-QS-15, US-TAU-01, SG-TYPE-04, issue 2637): at the normal
// text size the decision row stands 24 px under the card and is 113 px high, also with a result (issue 3072); at 200 % text the card
// keeps the height of its content, the frame scrolls, and the buttons never lie over the card. The play measures the real boxes, so
// the browser run (`make sb-test`, the conformance) judges it; jsdom has no layout and the play returns before its first measure.
const meta = {
  title: "swap/MatchDeck/DeckFit",
  component: FramedDeck,
  decorators: [withRouter],
} satisfies Meta<typeof FramedDeck>;

export default meta;
type Story = StoryObj<typeof meta>;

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

// A short phone window, 360 x 640 px (US-QS-15, issue 3072): the picture is lower, so both names, one of them on two lines, the
// friend, the reason and two facts stand above the pinned decision row without a scroll.
export const ShortWindowLongestCard: Story = {
  render: () => <FramedDeck longest />,
  play: async ({ canvasElement }) => judgeShortWindow(canvasElement),
};

// The last card of a round (issue 3072): the same row, 24 px under the card.
export const LastCardRowUnderCard: Story = {
  render: () => <FramedDeck single />,
  play: async ({ canvasElement }) => judgeDeckFit(canvasElement, "normal"),
};

// After "Anfragen" the line "Angefragt · Rückgängig" lies over the top of the next card; nothing moves (US-TAU-02, SG-FEED-05).
export const ResultLineOverCard: Story = {
  render: () => <FramedDeck answers />,
  play: async ({ canvasElement }) => judgeResultOverCard(canvasElement, "yes"),
};

// After "Ablehnen" the notice "Abgelehnt: …" and its "Rückgängig" lie over the top of the next card the same way; nothing moves
// and nothing appears above the card (issue 3072).
export const UndoOverCard: Story = {
  render: () => <FramedDeck answers />,
  play: async ({ canvasElement }) => judgeResultOverCard(canvasElement, "no"),
};

// The undo of a Yes is refused (US-TAU-06, US-TAU-02, issue 3238, P-10): the refusal card lies on the next card, as high as it, over a row with "Weiter" alone.
export const UndoErrorIsVisible: Story = {
  render: () => <FramedDeck undoFails />,
  play: async ({ canvasElement }) => judgeUndoError(canvasElement),
};
