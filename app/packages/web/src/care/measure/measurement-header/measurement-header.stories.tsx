import type { Meta, StoryObj } from "@storybook/react-vite";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { FactLineCases } from "./measurement-header.frame";
import { judgeFactLine } from "./measurement-header.play";

// The fact line "Letzte Messung" of the measure sheet and the line of the link under it, in the frame of a 360 px phone (US-QS-32,
// SG-FEED-05, issue 2940). Each case stands before a save (the last measurement is dated long ago) and after it ("heute"), for a
// plant and for a cutting, with values of 3 and 4 digits. The play measures the real boxes, so the browser run (`make sb-test`, the
// conformance) judges it; jsdom has no layout and the play returns before its first measure.
const meta = {
  title: "care/MeasurementHeader/FactLine",
  component: FactLineCases,
  decorators: [withRouter],
} satisfies Meta<typeof FactLineCases>;

export default meta;
type Story = StoryObj<typeof meta>;

// Every wording of the date, with and without the badge: one height, the link line at the same place, the value in one line.
export const StaysPutAfterASave: Story = {
  render: () => <FactLineCases />,
  play: async ({ canvasElement }) => judgeFactLine(canvasElement),
};
