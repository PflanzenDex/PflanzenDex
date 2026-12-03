import type { Meta, StoryObj } from "@storybook/react-vite";
import { FramedDeck } from "./deck-fit.frame";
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
