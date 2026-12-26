// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { Button } from "@/shared/ui/button";
import { ResponsiveModal } from "./responsive-modal";

// US-QS-32 · SG-STATE-05 · issue 1866: with a sheet or a dialog open, the offline note stands in its flow under the title.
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

// The note of a sheet and a dialog is one short line, no title and no body (owner decision, issue 1866). Without a write
// that is kept and sent later it says only that the device is offline (issue 3223).
const SHORT = "Du bist offline.";

function Modal(props: { offlineNote?: boolean }) {
  return (
    <ResponsiveModal
      trigger={<button>Öffnen</button>}
      title="Messen"
      {...(props.offlineNote === undefined ? {} : { offlineNote: props.offlineNote })}
    >
      <label>
        Wert
        <input defaultValue="12" />
      </label>
      <button type="button">Sichern</button>
    </ResponsiveModal>
  );
}

async function open() {
  await userEvent.click(screen.getByRole("button", { name: "Öffnen" }));
  return screen.findByRole("dialog", { name: "Messen" });
}

describe("US-QS-32 · SG-STATE-05 · issue 1866 the offline note stands in the flow of an open sheet and dialog", () => {
  it.each([
    ["a sheet below md", 360, "[data-sheet-body]"],
    ["a dialog from md", 1024, "[data-scroll-region]"],
  ])(
    "US-QS-32 · SG-STATE-05 %s: offline, the note is the first thing of the content, directly under the title, and no control is before it",
    async (_name, width, region) => {
      setViewportWidth(width);
      setOnline(false);
      render(<Modal />);
      const dialog = await open();
      const note = within(dialog).getByRole("note");
      expect(note.textContent).toBe(SHORT);
      const scroll = dialog.querySelector(region);
      // In the flow, inside the scroll region of the content: the note scrolls with it and never covers it (SG-FEED-05).
      expect(scroll?.contains(note)).toBe(true);
      // Nothing of the note is fixed, absolute, sticky or lets pointer input through: it covers nothing.
      const flow = [note, ...Array.from(note.querySelectorAll("*"))];
      for (const el of flow)
        expect(el.className.toString()).not.toMatch(
          /\b(fixed|absolute|sticky|pointer-events-none)\b/,
        );
      // The first of the content, before the field and the button.
      const field = within(dialog).getByLabelText("Wert");
      const save = within(dialog).getByRole("button", { name: "Sichern" });
      for (const control of [field, save])
        expect(
          note.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      // The title comes before the note.
      const title = within(dialog).getByText("Messen", { selector: "[id]" });
      expect(title.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );

  it.each([
    ["a sheet below md", 360],
    ["a dialog from md", 1024],
  ])("US-QS-32 · SG-STATE-05 %s: online there is no note", async (_name, width) => {
    setViewportWidth(width);
    setOnline(true);
    render(<Modal />);
    const dialog = await open();
    expect(within(dialog).queryByRole("note")).toBeNull();
    expect(within(dialog).queryByText(SHORT)).toBeNull();
  });

  it("US-QS-32 · SG-STATE-05 the note comes and goes with the network while the sheet stays open, and the content keeps its state", async () => {
    setViewportWidth(360);
    setOnline(true);
    render(<Modal />);
    const dialog = await open();
    const field = within(dialog).getByLabelText<HTMLInputElement>("Wert");
    await userEvent.clear(field);
    await userEvent.type(field, "34");
    setOnline(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(within(dialog).getByRole("note").textContent).toBe(SHORT);
    // The same field, not a new one: nothing was remounted, so what was typed stays (P-10).
    expect(within(dialog).getByLabelText<HTMLInputElement>("Wert")).toBe(field);
    expect(field.value).toBe("34");
    setOnline(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(within(dialog).queryByRole("note")).toBeNull();
    expect(field.value).toBe("34");
  });

  it("US-QS-32 · SG-FEED-04 · SG-FEED-02 the note in the sheet adds no announcement: the shell says it once, the note is no live region", async () => {
    setViewportWidth(360);
    setOnline(false);
    render(
      <AnnouncerProvider>
        <Modal />
      </AnnouncerProvider>,
    );
    const dialog = await open();
    expect(within(dialog).getByRole("note")).toBeTruthy();
    expect(within(dialog).queryByRole("status")).toBeNull();
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(dialog.querySelector("[aria-live]")).toBeNull();
    // The announcer's own region stays empty: only the shell's banner announces, and it is not part of this test.
    expect(document.querySelector('.sr-only[aria-live="polite"]')?.textContent).toBe("");
  });

  it("US-QS-32 · SG-STATE-05 one note only: a content that places the note itself (a layer) turns the modal's own off", async () => {
    setViewportWidth(360);
    setOnline(false);
    render(<Modal offlineNote={false} />);
    const dialog = await open();
    expect(within(dialog).queryByRole("note")).toBeNull();
  });
});

describe("US-QS-32 · SG-BTN-05 · issue 3223 a modal's note agrees with its actions", () => {
  it.each([
    ["a sheet below md", 360],
    ["a dialog from md", 1024],
  ])(
    "US-QS-32 · SG-BTN-05 %s with a control that needs a connection says only that the device is offline",
    async (_name, width) => {
      setViewportWidth(width);
      setOnline(false);
      render(
        <ResponsiveModal trigger={<button>Öffnen</button>} title="Messen">
          <Button needsNetwork>Löschen</Button>
        </ResponsiveModal>,
      );
      const dialog = await open();
      expect(within(dialog).getByRole("note").textContent).toBe("Du bist offline.");
      expect(dialog.textContent).not.toContain("warten");
    },
  );
});
