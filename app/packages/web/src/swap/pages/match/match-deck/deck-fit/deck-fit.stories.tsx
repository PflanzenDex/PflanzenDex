import type { Meta, StoryObj } from "@storybook/react-vite";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { atLargeText, FramedDeck } from "./deck-fit.frame";
import { judgeDeckFit, judgeNoSidewaysOverflow } from "./deck-fit.play";
import { judgeUndoError } from "./undo-error.play";

// The card of the match deck in the frame of the phone, 360 x 640 px (US-QS-15, US-TAU-01, SG-TYPE-04, issue 2637): at the normal
// text size the card takes the free height and the decision buttons sit below it; at 200 % text the card keeps the height of its
// content, the frame scrolls, and the buttons never lie over the card. The play measures the real boxes, so the browser run
// (`make sb-test`, the conformance) judges it; jsdom has no layout and the play returns before its first measure.
const meta = {
  title: "swap/MatchDeck/DeckFit",
  component: FramedDeck,
  decorators: [withRouter],
} satisfies Meta<typeof FramedDeck>;

export default meta;
type Story = StoryObj<typeof meta>;

// At the normal text size: the card fills the free height of the one-screen frame, the buttons stand below it, nothing scrolls.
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

// The undo of a Yes is refused (US-TAU-02, issue 3002, P-10): the error banner stands whole in the window, in the pinned decision row, not behind it.
export const UndoErrorIsVisible: Story = {
  render: () => <FramedDeck undoFails />,
  play: async ({ canvasElement }) => judgeUndoError(canvasElement),
};
