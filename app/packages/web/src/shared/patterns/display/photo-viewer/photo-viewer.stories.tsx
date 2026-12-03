import { createRef } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { PhotoViewer } from "./photo-viewer";

// Catalog of the full-screen photo viewer (US-QS-32, SG-PHOTO-05, F-0045). It is open in every story: the close control, Escape,
// a swipe down and Back close it in the app. Light and dark come from the theme toolbar; the backdrop is the same near-black in both.
const meta = {
  title: "data-display/PhotoViewer",
  component: PhotoViewer,
  decorators: [withRouter],
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    alt: "Foto von Bogenhanf vom 02.12.2026",
    opener: createRef<HTMLElement>(),
    onClose: () => undefined,
  },
} satisfies Meta<typeof PhotoViewer>;

export default meta;
type Story = StoryObj<typeof meta>;

const picture = (width: number, height: number) =>
  `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'><rect width='${width}' height='${height}' fill='%23558b6e'/><circle cx='${width / 2}' cy='${height / 2}' r='${Math.min(width, height) / 4}' fill='%23d9f0e0'/></svg>`;

export const Default: Story = { args: { src: picture(1200, 800) } };

/** A photo taller than the window is fitted to its height; it never forces a scroll. */
export const Portrait: Story = { args: { src: picture(600, 1200) } };
