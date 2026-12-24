import type { Meta, StoryObj } from "@storybook/react-vite";
import { check, must } from "@/shared/testing/story-frame/story-play";
import { AddAction } from "./add-action";

// The "+" of a list page (SG-HEAD-05, US-QS-32): one add action, the trailing-most item of the bar, named by what it creates.
const meta = {
  title: "shared/AddAction",
  component: AddAction,
  args: { label: "Pflanze anlegen" },
} satisfies Meta<typeof AddAction>;

export default meta;
type Story = StoryObj<typeof meta>;

const button = (canvas: HTMLElement) => must(canvas.querySelector("button"), "the add action");

export const Ready: Story = {
  args: { onAdd: () => undefined },
  play: ({ canvasElement }) => {
    check(!button(canvasElement).disabled, "the add action is active");
    check(
      button(canvasElement).getAttribute("aria-label") === "Pflanze anlegen",
      "it is named by what it creates",
    );
  },
};

/** While the list loads there is nothing to add to yet: the action waits in its place (SG-BTN-05). */
export const Waiting: Story = {
  play: ({ canvasElement }) => {
    check(button(canvasElement).disabled, "the add action waits inactive");
  },
};

/** An action that opens a layer on the same page says so. */
export const OpensALayer: Story = {
  args: { label: "Gerät erfassen", opensDialog: true, onAdd: () => undefined },
  play: ({ canvasElement }) => {
    check(button(canvasElement).getAttribute("aria-haspopup") === "dialog", "it names its layer");
  },
};
