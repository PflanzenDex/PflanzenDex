import type { Meta, StoryObj } from "@storybook/react-vite";
import { texts } from "@/shared/lib/text-rules/texts";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import table from "../../../../swap.de.json";
import { atLargeText, FramedDeck } from "../deck-fit/deck-fit.frame";
import { judgeInfoButton } from "./deck-help.play";

// The info button of the match deck in the frame of the page (US-QS-15, SG-TOUCH-01, DS-37, issue 2611): its whole 44 px target
// and its focus ring stand inside the frame, clear of the counter text and of the card. The play measures the real boxes, so the
// browser run (`make sb-test`, the conformance) judges it; jsdom has no layout and the play returns before its first measure.
// The play names the text size it judges and waits until the deck follows it (issue 2643).
const meta = {
  title: "swap/MatchDeck/DeckHelp",
  component: FramedDeck,
  decorators: [withRouter],
} satisfies Meta<typeof FramedDeck>;

export default meta;
type Story = StoryObj<typeof meta>;

// At the normal text size: the first line of the frame holds the counter and the info button.
export const InfoButtonInFrame: Story = {
  render: () => <FramedDeck />,
  play: async ({ canvasElement }) => judgeInfoButton(canvasElement, "normal"),
};

// The way to the lists stands at the other end of the same row, as large and as clear (US-TAU-06, issue 3316).
export const AnswersButtonInFrame: Story = {
  render: () => <FramedDeck />,
  play: async ({ canvasElement }) =>
    judgeInfoButton(canvasElement, "normal", texts(table)("match.answers.title")),
};

// At 200 % text (set before the deck mounts; the deck follows a few frames later, issue 2617): the play waits for the follow, then
// the same boxes stand clear.
export const InfoButtonAtLargeText: Story = {
  render: () => <FramedDeck />,
  beforeEach: atLargeText,
  play: async ({ canvasElement }) => judgeInfoButton(canvasElement, "large"),
};
