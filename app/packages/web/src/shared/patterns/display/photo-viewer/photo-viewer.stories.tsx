import { useRef, useState, type ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/shared/ui/button";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { PhotoViewer } from "./photo-viewer";

// Catalog of the full-screen photo viewer (US-QS-32, SG-PHOTO-05, F-0045). Every story keeps its own open state, so Escape and the
// close control really close it (DS-40); in the app the history owns that state (`usePhotoViewer`). Light and dark come from the
// theme toolbar; the backdrop is the same near-black in both.
const meta = {
  title: "data-display/PhotoViewer",
  component: PhotoViewer,
  decorators: [withRouter],
  parameters: { layout: "fullscreen" },
  args: {
    open: false,
    src: "",
    alt: "Foto von Bogenhanf vom 02.12.2026",
    opener: { current: null },
    onClose: () => undefined,
  },
} satisfies Meta<typeof PhotoViewer>;

export default meta;
type Story = StoryObj<typeof meta>;

const picture = (width: number, height: number) =>
  `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'><rect width='${width}' height='${height}' fill='%23558b6e'/><circle cx='${width / 2}' cy='${height / 2}' r='${Math.min(width, height) / 4}' fill='%23d9f0e0'/></svg>`;

/**
 * The viewer with its own open state. With a trigger it is opened by a button, as a photo is, and the focus returns to that
 * button when it closes; without one it is open on load.
 */
function Viewer(props: {
  src: string | null;
  alt: string;
  trigger: boolean;
  message?: ReactNode;
  caption?: ReactNode;
}) {
  const [open, setOpen] = useState(!props.trigger);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      {props.trigger ? (
        <Button ref={opener} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          Foto groß öffnen
        </Button>
      ) : null}
      <PhotoViewer
        open={open}
        src={props.src}
        alt={props.alt}
        message={props.message}
        caption={props.caption}
        opener={opener}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** Closed, with the button that opens it: the photo of a plant. */
export const Default: Story = {
  render: (args) => <Viewer src={picture(1200, 800)} alt={args.alt} trigger />,
};

/** Open on load: the viewer as it shows after the tap. */
export const Open: Story = {
  render: (args) => <Viewer src={picture(1200, 800)} alt={args.alt} trigger={false} />,
};

/** A photo taller than the window is fitted to its height; it never forces a scroll. */
export const Portrait: Story = {
  render: (args) => <Viewer src={picture(600, 1200)} alt={args.alt} trigger={false} />,
};

/** A photo with its source and license under it, as the picture of a wish shows it (US-WUN-04, US-WUN-06). */
export const WithCaption: Story = {
  render: (args) => (
    <Viewer
      src={picture(1200, 800)}
      alt={args.alt}
      trigger={false}
      caption="Quelle: Anna Beispiel · Lizenz: CC BY-SA 4.0"
    />
  ),
};

/** The full copy is on its way: the viewer is open and says so (P-10). */
export const Loading: Story = {
  render: (args) => (
    <Viewer
      src={null}
      alt={args.alt}
      trigger={false}
      message={<p role="status">Bild wird geladen …</p>}
    />
  ),
};

/** The full copy cannot be read: the viewer says why and closes like any other. */
export const Failed: Story = {
  render: (args) => (
    <Viewer
      src={null}
      alt={args.alt}
      trigger={false}
      message={<p role="alert">Das Bild gibt es bei Wikimedia Commons nicht mehr.</p>}
    />
  ),
};
