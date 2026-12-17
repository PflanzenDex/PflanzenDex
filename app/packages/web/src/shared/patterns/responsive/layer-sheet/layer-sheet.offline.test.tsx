// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerOpener, LayerSheet } from "./layer-sheet";

// US-QS-32 · SG-STATE-05 · issue 1866: a layer open offline says so, at the top of its scrolling content (SG-FEED-05).
beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

afterEach(() => {
  cleanup();
  delete (navigator as { onLine?: boolean }).onLine;
});

const setOnline = (online: boolean) =>
  Object.defineProperty(navigator, "onLine", { configurable: true, value: online });

// The note of a layer is one short line, no title and no body (owner decision, issue 1866).
const SHORT = "Du bist offline. Änderungen warten.";

function renderLayer() {
  return render(
    <MemoryRouter initialEntries={["/start"]}>
      <LayerHost>
        <LayerOpener id="pflanze">Pflanze</LayerOpener>
        <LayerSheet
          id="pflanze"
          title="Monstera"
          topAction={<button type="button">Gießen</button>}
          primaryAction={<button type="button">Fertig</button>}
        >
          <ul>
            <li>
              <button type="button">Beobachtung</button>
            </li>
          </ul>
        </LayerSheet>
      </LayerHost>
    </MemoryRouter>,
  );
}

async function open() {
  await userEvent.click(screen.getByRole("button", { name: "Pflanze" }));
  return screen.findByRole("dialog", { name: "Monstera" });
}

describe("US-QS-32 · SG-STATE-05 · issue 1866 a layer open offline carries the offline note", () => {
  it.each([
    ["a sheet below md", 360],
    ["a dialog from md", 1024],
  ])(
    "US-QS-32 · SG-STATE-05 %s: the one note is the first thing of the scroll region, under the quick actions that stay and before the content",
    async (_name, width) => {
      setViewportWidth(width);
      setOnline(false);
      renderLayer();
      const dialog = await open();
      // One note, not one of the modal and one of the layer (SG-FEED-02).
      const notes = within(dialog).getAllByRole("note");
      expect(notes).toHaveLength(1);
      const note = notes[0] as HTMLElement;
      expect(note.textContent).toBe(SHORT);
      const body = dialog.querySelector("[data-layer-body]") as HTMLElement;
      const region = body.querySelector("[data-scroll-region]") as HTMLElement;
      // In the flow of the scrolling content, so it scrolls away with it and the browser keeps the visible rows in place
      // when it appears while the layer is scrolled (SG-FEED-05); the quick actions above the region do not scroll.
      expect(region.firstElementChild).toBe(note);
      const action = within(dialog).getByRole("button", { name: "Gießen" });
      expect(region.contains(action)).toBe(false);
      const item = within(dialog).getByRole("button", { name: "Beobachtung" });
      expect(note.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(note.className).not.toMatch(/\b(fixed|absolute|sticky|pointer-events-none)\b/);
    },
  );

  it("US-QS-32 · SG-STATE-05 online the layer shows no note, and the note comes with the network without a reload", async () => {
    setViewportWidth(360);
    setOnline(true);
    renderLayer();
    const dialog = await open();
    expect(within(dialog).queryByRole("note")).toBeNull();
    setOnline(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(within(dialog).getAllByRole("note")).toHaveLength(1);
    setOnline(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(within(dialog).queryByRole("note")).toBeNull();
  });
});
