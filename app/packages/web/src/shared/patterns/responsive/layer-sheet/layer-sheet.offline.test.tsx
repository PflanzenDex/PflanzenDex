// @vitest-environment jsdom
import { useState, type ReactNode } from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { useRepeatKey, useWriteAction } from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { Button } from "@/shared/ui/button";
import { FormBar } from "@/shared/ui/form-bar";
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

// The note of a layer is one short line, no title and no body (owner decision, issue 1866). Issue 3223: it says that
// changes wait only where the layer holds a write that is kept and sent later.
const STATE = "Du bist offline.";
const WAITS = "Du bist offline. Änderungen warten.";
const REASON = "Du bist offline. Das geht erst wieder mit Verbindung.";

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
      expect(note.textContent).toBe(STATE);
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

// The texts a keeper can see: the bar keeps a second copy of its reason for assistive technology (`sr-only`).
const seen = (dialog: HTMLElement, text: string) =>
  within(dialog)
    .queryAllByText(text)
    .filter((element) => !element.classList.contains("sr-only"));

async function renderOpen(body: ReactNode) {
  render(
    <MemoryRouter initialEntries={["/start"]}>
      <LayerHost>
        <LayerOpener id="licht">Licht öffnen</LayerOpener>
        <LayerSheet id="licht" title="Licht">
          {body}
        </LayerSheet>
      </LayerHost>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("button", { name: "Licht öffnen" }));
  return screen.findByRole("dialog", { name: "Licht" });
}

const token = async () => "token";

/** A write that is kept offline and sent later (US-QS-10). */
function Keeps() {
  useWriteAction(token, () => undefined);
  return <Button>Sichern</Button>;
}

/** A write that does not pass the outbox: offline it is refused. */
function SendsDirectly() {
  useRepeatKey();
  return <Button>Wählen</Button>;
}

function ActionThatLeaves() {
  const [shown, setShown] = useState(true);
  return (
    <>
      {shown ? <Button needsNetwork>Löschen</Button> : null}
      <Button onClick={() => setShown(false)}>Weiter</Button>
    </>
  );
}

describe("US-QS-32 · SG-BTN-05 · issue 3223 what a layer says offline agrees with what its actions do", () => {
  it.each([
    ["a sheet below md", 360],
    ["a dialog from md", 1024],
  ])(
    "US-QS-32 · SG-BTN-05 %s whose form needs a connection says so once, at its bar, and nothing says that changes wait",
    async (_name, width) => {
      setViewportWidth(width);
      setOnline(false);
      const dialog = await renderOpen(
        <form id="schwellen">
          <input aria-label="Sehr nah ab" defaultValue="30" />
          <FormBar formId="schwellen" needsNetwork>
            Sichern
          </FormBar>
        </form>,
      );
      expect(seen(dialog, REASON)).toHaveLength(1);
      expect(within(dialog).queryByRole("note")).toBeNull();
      expect(dialog.textContent).not.toContain("warten");
    },
  );

  it("US-QS-32 · SG-BTN-05 a layer with a control that needs a connection says only that the device is offline; the reason stands at the control", async () => {
    setViewportWidth(360);
    setOnline(false);
    const dialog = await renderOpen(<Button needsNetwork>Löschen</Button>);
    expect(within(dialog).getByRole("note").textContent).toBe(STATE);
    expect(seen(dialog, REASON)).toHaveLength(1);
    expect(within(dialog).getByRole("button", { name: "Löschen" }).ariaDisabled).toBe("true");
    expect(dialog.textContent).not.toContain("warten");
  });

  it("US-QS-32 · US-QS-10 · issue 3223 a layer whose changes are kept says that they wait and blocks nothing", async () => {
    setViewportWidth(360);
    setOnline(false);
    const dialog = await renderOpen(<Keeps />);
    expect(within(dialog).getByRole("note").textContent).toBe(WAITS);
    expect(within(dialog).getByRole("button", { name: "Sichern" }).ariaDisabled).toBeNull();
    expect(seen(dialog, REASON)).toHaveLength(0);
  });

  it.each([
    ["without any write", <Button key="none">Weiter</Button>],
    ["whose write is not kept", <SendsDirectly key="direct" />],
    [
      "with one kept write and one that is not",
      <div key="both">
        <Keeps />
        <SendsDirectly />
      </div>,
    ],
  ])("US-QS-32 · issue 3223 a layer %s does not say that changes wait", async (_name, body) => {
    setViewportWidth(360);
    setOnline(false);
    const dialog = await renderOpen(body);
    expect(within(dialog).getByRole("note").textContent).toBe(STATE);
  });

  it("US-QS-32 · issue 3223 the note follows the layer: the control that needs a connection leaves, the note says again that changes wait", async () => {
    setViewportWidth(360);
    setOnline(false);
    const dialog = await renderOpen(
      <>
        <Keeps />
        <ActionThatLeaves />
      </>,
    );
    expect(within(dialog).getByRole("note").textContent).toBe(STATE);
    await userEvent.click(within(dialog).getByRole("button", { name: "Weiter" }));
    expect(within(dialog).getByRole("note").textContent).toBe(WAITS);
  });
});
