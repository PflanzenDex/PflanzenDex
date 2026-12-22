import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  closeLayer,
  drag,
  heightOf,
  layerOf,
  liveText,
  openLayer,
  openTwoHeights,
  swipeFinger,
  press,
  sheetOf,
  visibleHeight,
  waitForHeight,
  waitForKind,
} from "@/shared/testing/story-frame/sheet-play";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { hasLayout, waitUntil } from "@/shared/testing/story-frame/story-play";
import type { ReactNode } from "react";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { Button } from "@/shared/ui/button";
import { LayerHost, LayerOpener, LayerSheet } from "./layer-sheet";

// Plays of the sheet and layer heights (US-QS-15, owner decision 4 of 2026-11-21, issue 2412; owner answers 2026-11-21,
// issue 2415; owner decisions of 2026-12-22, issue 3074; US-QS-32, SG-SHEET-02): a fitting content, the opening height of at
// most 3/4, drag and snap, the tap on the handle, the first scroll upward at the opening height and the arrow keys with
// their announcement. There is no button for the height. The plays
// of 200 % text, reduced motion, Escape and Back, the unsaved-input question and the scroll region are in
// `layer-sheet.states.stories`. A play measures only where there is layout (the browser run of the conformance, 360 x 640
// px); the jsdom run checks the rest.
const meta = {
  title: "shared/LayerSheet/Heights",
  component: LayerSheet,
  decorators: [withRouter],
  // The stories render their own layer (`Layer`); the args only satisfy the component's props.
  args: { id: "details", title: "Details", children: null },
  // `Layer` is the helper of these stories and of `layer-sheet.states.stories`, no story.
  excludeStories: ["Layer"],
} satisfies Meta<typeof LayerSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The layer of the stories of the heights (US-QS-15): its opener, a title, a primary action in its top bar and a list of 30 lines. */
const LINES = Array.from(
  { length: 30 },
  (_, index) => `Hinweis ${index + 1} zur Pflege dieser Pflanze.`,
);

/** A layer with its opener, inside the frame; `long` content is longer than 3/4 of the window, short content fits. */
export function Layer(props: { long?: boolean; children?: ReactNode }) {
  return (
    <AnnouncerProvider>
      <LayerHost>
        <LayerOpener id="details">Details ansehen</LayerOpener>
        <LayerSheet id="details" title="Details" primaryAction={<Button>Sichern</Button>}>
          {props.children ?? (
            <ul className="flex flex-col gap-2">
              {(props.long ? LINES : LINES.slice(0, 2)).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </LayerSheet>
      </LayerHost>
    </AnnouncerProvider>
  );
}

/** The opening height of a long sheet: at most 3/4 of the visible window (SG-SHEET-02). */
const openingHeight = () => Math.round(visibleHeight() * 0.75);
const atOpening = (sheet: HTMLElement, what: string) => waitForHeight(sheet, openingHeight(), what);

// A content that fits within 3/4 of the window opens at the height of its content.
export const FitsContent: Story = {
  render: () => <Layer />,
  play: async ({ canvasElement }) => {
    await openLayer(canvasElement);
    const sheet = sheetOf();
    if (sheet && hasLayout(sheet)) {
      await waitForKind(sheet, "fit");
      if (heightOf(sheet) >= openingHeight())
        throw new Error("play: a short content must open below the opening height");
      if (sheet.querySelector('[data-sheet-handle][role="separator"]'))
        throw new Error("play: a sheet with one height has no control for the height");
    }
    await closeLayer();
  },
};

// A longer content opens at 3/4 of the window; there is no button for the height, and a pointer drag on the content does not change it.
export const TwoHeights: Story = {
  render: () => <Layer long />,
  play: async ({ canvasElement }) => {
    await openLayer(canvasElement);
    const sheet = sheetOf();
    if (sheet && hasLayout(sheet)) {
      await waitForKind(sheet, "two");
      await atOpening(sheet, "the sheet opens at 3/4 of the window");
      if (document.querySelector('button[aria-label="Vollbild"], button[aria-label="Teilhöhe"]'))
        throw new Error("play: there is no button for the height");
      const region = sheet.querySelector<HTMLElement>("[data-layer-body] > [data-scroll-region]");
      if (!region || region.scrollHeight <= region.clientHeight)
        throw new Error("play: the content must scroll inside the sheet at full height");
      const first = region.firstElementChild ?? region;
      drag(first, 500, 400, 300);
      await atOpening(sheet, "a pointer drag on the content does not change the height");
    }
    await closeLayer();
  },
};

// A drag on the handle snaps to the nearer height; a long drag down below the opening height closes the sheet.
export const DragSnaps: Story = {
  render: () => <Layer long />,
  play: async ({ canvasElement }) => {
    const sheet = await openTwoHeights(canvasElement);
    if (!sheet) return;
    const handle = sheet.querySelector<HTMLElement>("[data-sheet-handle]");
    if (!handle) throw new Error("play: the handle is missing");
    const middle = visibleHeight() / 2;
    drag(handle, middle, middle - 200, middle - 250);
    await waitForHeight(sheet, visibleHeight(), "a drag up snaps to full height");
    drag(handle, 60, 150, 200);
    await atOpening(sheet, "a short drag down snaps back to the opening height");
    drag(handle, middle, middle + 150, middle + 300);
    await waitUntil(() => layerOf() === null, "a long drag down closes the sheet", 3000);
  },
};

// Scrolling the content up at the opening height first grows the sheet to full height; the next swipe scrolls the content (US-QS-32,
// SG-SHEET-02). A swipe down drags the sheet only when the content is at its top; otherwise the content scrolls (US-QS-15).
export const GrowOnScroll: Story = {
  render: () => <Layer long />,
  play: async ({ canvasElement }) => {
    const sheet = await openTwoHeights(canvasElement);
    if (!sheet) return;
    const region = sheet.querySelector<HTMLElement>("[data-layer-body] > [data-scroll-region]");
    const first = region?.firstElementChild;
    if (!region || !first) throw new Error("play: the content of the layer is missing");
    const middle = visibleHeight() / 2;
    // Not at the top: a swipe down scrolls the content and the sheet keeps its height.
    region.scrollTop = 80;
    swipeFinger(first, middle + 100, middle + 200, middle + 300);
    await atOpening(sheet, "the sheet keeps its height while the content scrolls");
    // At the opening height a swipe up first grows the sheet to full height, and says so.
    region.scrollTop = 0;
    swipeFinger(first, middle + 200, middle + 100);
    await waitForHeight(sheet, visibleHeight(), "a swipe up at the opening height grows the sheet");
    await waitUntil(() => liveText() === "Details, Vollbild", "the growth is announced");
    // At full height the next swipe up scrolls and the height stays.
    swipeFinger(first, middle + 200, middle + 100);
    await waitForHeight(sheet, visibleHeight(), "a swipe up at full height keeps the height");
    // At the top, a swipe down drags the sheet: a long one below the opening height closes it.
    swipeFinger(first, middle - 100, middle + 100, middle + 400);
    await waitUntil(
      () => layerOf() === null,
      "a long swipe down at the top closes the sheet",
      3000,
    );
  },
};

// A tap on the handle and the arrow keys change the height and announce it; arrow down at the opening height never closes the sheet.
export const TapAndKeys: Story = {
  render: () => <Layer long />,
  play: async ({ canvasElement }) => {
    const sheet = await openTwoHeights(canvasElement);
    if (!sheet) return;
    const handle = sheet.querySelector<HTMLElement>("[data-sheet-handle]") as HTMLElement;
    handle.click();
    await waitForHeight(
      sheet,
      visibleHeight(),
      "a tap on the handle grows the sheet to full height",
    );
    await waitUntil(() => liveText() === "Details, Vollbild", "the change is announced");
    handle.click();
    await atOpening(sheet, "a second tap returns to the opening height");
    await waitUntil(() => liveText() === "Details, Teilhöhe", "the way back is announced");
    handle.focus();
    press(handle, "ArrowUp");
    await waitForHeight(sheet, visibleHeight(), "arrow up grows the sheet to full height");
    await waitUntil(
      () => handle.getAttribute("aria-valuetext") === "Details, Vollbild",
      "the value text of the handle says the new height",
    );
    press(handle, "ArrowDown");
    await atOpening(sheet, "arrow down returns it to the opening height");
    const said = liveText();
    press(handle, "ArrowDown");
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (layerOf() === null || liveText() !== said)
      throw new Error(
        "play: arrow down at the opening height must keep the sheet open and say nothing",
      );
    await closeLayer();
  },
};
