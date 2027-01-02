// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Context, type Api } from "@/shared/platform/announcer/context";
import { UNDO_MS } from "../undo-row/use-undo";
import { ChangeLine } from "./change-line";
import { useChangeUndo } from "./use-change-undo";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** One item with a value: a change holds the value from before, the label row of its control shows the undo. */
function Item(props: { revert: (before: string) => Promise<boolean>; busy?: boolean }) {
  const changes = useChangeUndo<string>();
  return (
    <section>
      <ChangeLine
        result={changes.resultOf("a", props.revert, "Zurückgesetzt.")}
        subject="Zustand von Lampe"
        busy={props.busy ?? false}
        label={<span>Zustand</span>}
      >
        <button type="button" onClick={() => changes.hold("a", "alt", "Defekt gesichert.")}>
          Ändern
        </button>
      </ChangeLine>
    </section>
  );
}

const root = () => document.querySelector("section > div") as HTMLElement;
const control = () => screen.getByRole("button", { name: "Ändern" });
const undo = () => screen.getByRole("button", { name: /^Rückgängig/ });
const noUndo = () => screen.queryByRole("button", { name: /^Rückgängig/ });
/** The hidden twin of the button: it keeps the button's width in the label row and has no height. */
const keeper = () => root().querySelector("[aria-hidden=true].invisible") as HTMLElement;
const highlight = () => root().querySelector(".animate-changed");
const classes = (el: Element) => el.className.split(" ");
const announced = () => {
  const announce = vi.fn();
  const api: Api = { announce, buffer: vi.fn(), note: null };
  return { announce, api };
};

describe("US-QS-15 · SG-SHAPE-09 · SG-FEED-05 the undo of a change takes no room of its own", () => {
  it("US-QS-15 · SG-SHAPE-09 at rest there is the label row and the control only: no line, no reserved height", () => {
    render(<Item revert={vi.fn(async () => true)} />);
    expect(noUndo()).toBeNull();
    expect(highlight()).toBeNull();
    expect(root().querySelector('[class*="min-h-"]')).toBeNull();
    // Two cells of the label row and the control below them; nothing below the control.
    expect(root().children).toHaveLength(3);
  });

  it("US-QS-15 · SG-FEED-05 the label row keeps the button's width free at rest and with the button, so nothing rewraps", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    expect(classes(root())).toContain("grid-cols-[minmax(0,1fr)_auto]");
    const atRest = keeper();
    expect(atRest.textContent).toBe("Rückgängig");
    expect(classes(atRest)).toEqual(expect.arrayContaining(["invisible", "h-0"]));
    await userEvent.setup().click(control());
    expect(keeper()).toBe(atRest);
    // The button lies above its twin and takes no part in the flow.
    expect(classes(undo())).toContain("absolute");
  });

  it("US-QS-15 · SG-FEED-03 a change shows only 'Rückgängig' at the end of the label row, no result text", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    await userEvent.setup().click(control());
    expect(undo().textContent).toBe("Rückgängig");
    expect(undo().getAttribute("aria-label")).toBe("Rückgängig: Zustand von Lampe");
    expect(root().textContent).not.toContain("Defekt");
    expect(root().textContent).not.toContain("·");
    const cell = undo().parentElement as HTMLElement;
    expect(classes(cell)).toEqual(expect.arrayContaining(["col-start-2", "row-start-1"]));
    const label = screen.getByText("Zustand").parentElement as HTMLElement;
    expect(classes(label)).toContain("row-start-1");
    expect(classes(control().parentElement as HTMLElement)).toContain("row-start-2");
  });

  it("US-QS-15 · SG-TOUCH-01 the hit area is 44 px high and hangs upward from the label row, clear of the control", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    await userEvent.setup().click(control());
    expect(classes(undo())).toEqual(
      expect.arrayContaining(["h-11", "min-w-[44px]", "-bottom-1", "right-0", "items-end"]),
    );
  });

  it("US-QS-15 · issue 2536 the button follows its control in the DOM and is the next stop of the keyboard", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    const user = userEvent.setup();
    await user.click(control());
    expect(document.activeElement).toBe(control());
    expect(control().compareDocumentPosition(undo()) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await user.tab();
    expect(document.activeElement).toBe(undo());
  });

  it("US-QS-15 · SG-MOTION-07 the label row is highlighted, again for a repeated change, and control and button stay mounted", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    const user = userEvent.setup();
    const button = control();
    await user.click(button);
    const first = highlight();
    const firstUndo = undo();
    expect(first).not.toBeNull();
    expect(classes(first as Element)).toContain("row-start-1");
    await user.click(button);
    // A new key mounts a new highlight, so the animation plays again.
    expect(highlight()).not.toBe(first);
    expect(control()).toBe(button);
    expect(undo()).toBe(firstUndo);
  });
});

describe("US-QS-32 · SG-FEED-03 a change stays in place with its undo", () => {
  it("US-QS-32 · SG-FEED-03 the undo hands the value from before to the write, goes away and says it once", async () => {
    const { announce, api } = announced();
    const revert = vi.fn(async () => true);
    render(
      <Context.Provider value={api}>
        <Item revert={revert} />
      </Context.Provider>,
    );
    await userEvent.setup().click(control());
    expect(announce).toHaveBeenCalledWith("Defekt gesichert.");
    await userEvent.setup().click(undo());
    expect(revert).toHaveBeenCalledWith("alt");
    await waitFor(() => expect(noUndo()).toBeNull());
    await waitFor(() => expect(announce).toHaveBeenCalledWith("Zurückgesetzt."));
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it("US-QS-32 · P-10 an undo that the server refuses says nothing as done: the refusal shows where the write came from", async () => {
    const { announce, api } = announced();
    render(
      <Context.Provider value={api}>
        <Item revert={vi.fn(async () => false)} />
      </Context.Provider>,
    );
    await userEvent.setup().click(control());
    await userEvent.setup().click(undo());
    await waitFor(() => expect(noUndo()).toBeNull());
    expect(announce).not.toHaveBeenCalledWith("Zurückgesetzt.");
  });

  it("US-QS-32 · SG-FEED-03 the button goes away by itself after the undo window of 8 s (SG-FEED-03)", () => {
    vi.useFakeTimers();
    render(<Item revert={vi.fn(async () => true)} />);
    act(() => control().click());
    expect(undo()).toBeTruthy();
    act(() => void vi.advanceTimersByTime(UNDO_MS - 1));
    expect(undo()).toBeTruthy();
    act(() => void vi.advanceTimersByTime(1));
    expect(noUndo()).toBeNull();
    expect(UNDO_MS).toBe(8000);
  });

  it("US-QS-32 · F-0094 while a write runs the undo stays focusable, looks as before and a tap does nothing", async () => {
    const revert = vi.fn(async () => true);
    render(<Item revert={revert} busy />);
    await userEvent.setup().click(control());
    const button = undo() as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBeNull();
    await userEvent.setup().click(button);
    expect(revert).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-FEED-03 the undo never takes the focus from the control that caused the change (keepFocus, issue 2536)", () => {
    render(<Item revert={vi.fn(async () => true)} />);
    control().focus();
    act(() => control().click());
    expect(document.activeElement).toBe(control());
  });
});

describe("US-QS-15 the focus of 'Rückgängig' goes back to the control (issue 3130)", () => {
  const byName = (name: string) => screen.getByRole("button", { name });

  it("US-QS-15 Enter on the undo puts the focus on the control, not nowhere", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard("{Enter}");
    await user.tab();
    expect(document.activeElement).toBe(undo());
    await user.keyboard("{Enter}");
    expect(noUndo()).toBeNull();
    expect(document.activeElement).toBe(byName("Ändern"));
  });

  it("US-QS-15 a refused undo keeps the focus on the control as well", async () => {
    render(<Item revert={vi.fn(async () => false)} />);
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(byName("Ändern"));
  });

  it("US-QS-15 when the window ends with the focus on the undo, the control takes it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Item revert={vi.fn(async () => true)} />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.tab();
    await user.keyboard("{Enter}");
    await user.tab();
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS);
    });
    expect(noUndo()).toBeNull();
    expect(document.activeElement).toBe(byName("Ändern"));
  });

  it("US-QS-15 a focus that is elsewhere stays where it is when the window ends or the undo is tapped", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(
      <>
        <Item revert={vi.fn(async () => true)} />
        <button type="button">Woanders</button>
      </>,
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.tab();
    await user.keyboard("{Enter}");
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(byName("Woanders"));
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS);
    });
    expect(document.activeElement).toBe(byName("Woanders"));
  });
});
