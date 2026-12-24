// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { navItems } from "@/shared/patterns/navigation/navigation/navigation";
import { AppShell } from "../app-shell";
import { PAGE_MARGIN } from "@/shared/patterns/layout/page-sections/page-margin";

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

const TITLE = "Du bist offline";
const BODY =
  "Manches wird gesendet, sobald du wieder online bist. Anderes geht erst wieder mit Verbindung.";
const SPOKEN = `${TITLE}. ${BODY}`;
// The note in a sheet is one short line (owner decision, issue 1866); this sheet holds no write that waits (issue 3223).
const SHORT = "Du bist offline.";

const heard = () => document.querySelector('.sr-only[aria-live="polite"]')?.textContent;

function shellWithSheet() {
  return (
    <MemoryRouter initialEntries={["/"]}>
      <AppShell items={navItems({})}>
        <ResponsiveModal trigger={<button>Messen öffnen</button>} title="Messen">
          <button type="button">Sichern</button>
        </ResponsiveModal>
      </AppShell>
    </MemoryRouter>
  );
}

describe("US-QS-32 · SG-STATE-05 · SG-FEED-04 · issue 1866 the shell says offline once, also with a sheet open", () => {
  it("US-QS-32 · SG-FEED-04 offline with a sheet open the shell announced the state once, and the note in the sheet adds no second reading", async () => {
    setViewportWidth(360);
    setOnline(false);
    render(shellWithSheet());
    expect(heard()).toBe(SPOKEN);
    await userEvent.click(screen.getByRole("button", { name: "Messen öffnen" }));
    const dialog = await screen.findByRole("dialog", { name: "Messen" });
    // The same note, in the flow of the sheet: not a status, so it is not read as news a second time.
    const note = within(dialog).getByRole("note");
    expect(note.textContent).toBe(SHORT);
    expect(note.textContent).not.toContain(BODY);
    expect(within(dialog).queryByRole("status")).toBeNull();
    // The announcer's text is still the first announcement: a second one would carry a trailing no-break space.
    expect(heard()).toBe(SPOKEN);
    // The page behind the sheet keeps its status (it is hidden from the reader while the sheet is open).
    expect(screen.getAllByRole("status", { hidden: true })).toHaveLength(1);
  });

  it("US-QS-32 · SG-STATE-05 the note of the sheet comes and goes with the network while the sheet stays open, and the top note stays one", async () => {
    setViewportWidth(360);
    setOnline(true);
    render(shellWithSheet());
    await userEvent.click(screen.getByRole("button", { name: "Messen öffnen" }));
    const dialog = await screen.findByRole("dialog", { name: "Messen" });
    expect(within(dialog).queryByRole("note")).toBeNull();
    expect(heard()).toBe("");
    setOnline(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(within(dialog).getByRole("note").textContent).toBe(SHORT);
    expect(heard()).toBe(SPOKEN);
    setOnline(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(within(dialog).queryByRole("note")).toBeNull();
    expect(screen.queryAllByRole("status", { hidden: true })).toHaveLength(0);
  });

  it("US-QS-32 · SG-FEED-05 the note of the sheet is the first child of its content, so it pushes the controls down and covers none", async () => {
    setViewportWidth(360);
    setOnline(false);
    render(shellWithSheet());
    await userEvent.click(screen.getByRole("button", { name: "Messen öffnen" }));
    const dialog = await screen.findByRole("dialog", { name: "Messen" });
    const note = within(dialog).getByRole("note");
    const save = within(dialog).getByRole("button", { name: "Sichern" });
    expect(note.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.parentElement?.closest("[data-sheet-body]")).not.toBeNull();
    expect(note.className).not.toMatch(/\b(fixed|absolute|sticky|pointer-events-none)\b/);
  });
});

describe("US-QS-15 · SG-SHAPE-07 the offline note stands in the margin of the page (issue 3121)", () => {
  it("US-QS-15 · the note takes the margin of the page, as the content does", () => {
    setOnline(false);
    render(shellWithSheet());
    const note = screen.getByRole("status").className.split(" ");
    expect(note).toEqual(expect.arrayContaining(PAGE_MARGIN.around.split(" ")));
    const main = screen.getByRole("main").className.split(" ");
    expect(main).toEqual(expect.arrayContaining(PAGE_MARGIN.inside.split(" ")));
  });
});
