import type { Meta, StoryObj } from "@storybook/react-vite";
import { check } from "@/shared/testing/story-frame/story-play";
import { OutsideLinkText } from "./outside-link-text";

// Catalog of the text of an outside link (SG-PHOTO-04, US-QS-32): the icon follows the last word, also when it wraps; a
// long host wraps inside itself.
const meta = {
  title: "elements/OutsideLinkText",
  component: OutsideLinkText,
  args: { text: "Bild: Wikipedia (CC BY-SA)" },
  decorators: [
    (Story) => (
      <div className="w-[160px] bg-background p-4">
        <a href="#outside" className="inline-flex min-h-11 items-center text-sm underline">
          <Story />
        </a>
      </div>
    ),
  ],
} satisfies Meta<typeof OutsideLinkText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Wrapped: Story = {
  play: ({ canvasElement }) => {
    const icon = canvasElement.querySelector("svg") as SVGSVGElement;
    const run = icon.parentElement as HTMLElement;
    const lines = run.getClientRects();
    check(lines.length === 1, "the last word and the icon stay on one line");
    const word = run.getBoundingClientRect();
    check(icon.getBoundingClientRect().right <= word.right + 1, "the icon ends the text");
  },
};

export const LongHost: Story = {
  args: { text: "bilder.ein-sehr-langer-name-einer-gaertnerei.example.org" },
  decorators: [
    (Story) => (
      <div className="[overflow-wrap:anywhere]">
        <Story />
      </div>
    ),
  ],
  play: ({ canvasElement }) => {
    const icon = canvasElement.querySelector("svg") as SVGSVGElement;
    const frame = canvasElement.querySelector("a")?.parentElement as HTMLElement;
    check(frame.scrollWidth <= frame.clientWidth, "a long host never runs over its box");
    check(
      (icon.parentElement as HTMLElement).getClientRects().length === 1,
      "the end stays with the icon",
    );
  },
};
