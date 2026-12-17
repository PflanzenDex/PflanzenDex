import type { Meta, StoryObj } from "@storybook/react-vite";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { OfflineNote } from "./offline-note";

// The offline note in its two places (SG-STATE-05, SG-FEED-02, DS-54, issue 1866): the full note at the top of the content and
// the short one-line note under the title of an open sheet. Both stand in the flow; the sheet's note is no live region. The
// device counts as offline only while a story is on screen, then the flag is as it was. Light and dark come from the theme toolbar.
function Offline(props: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const had = Object.getOwnPropertyDescriptor(navigator, "onLine");
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    window.dispatchEvent(new Event("offline"));
    setReady(true);
    return () => {
      if (had) Object.defineProperty(navigator, "onLine", had);
      else delete (navigator as { onLine?: boolean }).onLine;
      window.dispatchEvent(new Event("online"));
    };
  }, []);
  return ready ? props.children : null;
}

const meta = {
  title: "shared/OfflineNote",
  component: OfflineNote,
  decorators: [
    (Story) => (
      <Offline>
        <div className="w-full max-w-sm p-4">
          <Story />
        </div>
      </Offline>
    ),
  ],
} satisfies Meta<typeof OfflineNote>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Under the top bar, at the top of the content, with the gutters of the page. */
export const Top: Story = { args: { where: "top" } };

/** Under the title of an open sheet or layer: one line, the first thing of its scrolling content, in the flow. */
export const InSheet: Story = { args: { where: "sheet", className: "mb-4" } };
