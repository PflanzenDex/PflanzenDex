// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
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

/** One item with a value: a change holds the value from before, the line says the result with its undo. */
function Item(props: { revert: (before: string) => Promise<boolean>; busy?: boolean }) {
  const changes = useChangeUndo<string>();
  return (
    <section>
      <button
        type="button"
        onClick={() =>
          changes.hold("a", "alt", { result: "Neu: Defekt", said: "Defekt gesichert." })
        }
      >
        Ändern
      </button>
      <ChangeLine
        result={changes.resultOf("a", props.revert, "Zurückgesetzt.")}
        subject="Zustand von Lampe"
        busy={props.busy ?? false}
      />
    </section>
  );
}

const line = () => document.querySelector("section > div") as HTMLElement;

describe("US-QS-32 · SG-FEED-03 a change stays in place with its undo", () => {
  it("US-QS-32 · SG-FEED-05 the line holds one text line at rest, so a result moves nothing", () => {
    render(<Item revert={vi.fn(async () => true)} />);
    expect(line().textContent).toBe("");
    expect(line().className.split(" ")).toContain("min-h-[1lh]");
  });

  it("US-QS-32 · SG-FEED-03 a held change reads '<result> · Rückgängig', is highlighted, and the undo is named by its visible word first (2.5.3)", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Ändern" }));
    expect(line().textContent).toBe("Neu: Defekt · Rückgängig");
    expect(line().className.split(" ")).toContain("animate-changed");
    expect(within(line()).getByRole("button", { name: /^Rückgängig/ })).toBeTruthy();
  });

  it("US-QS-32 · SG-FEED-03 the undo hands the value from before to the write, clears the line and says it once", async () => {
    const announce = vi.fn();
    const api: Api = { announce, buffer: vi.fn(), note: null };
    const revert = vi.fn(async () => true);
    render(
      <Context.Provider value={api}>
        <Item revert={revert} />
      </Context.Provider>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Ändern" }));
    expect(announce).toHaveBeenCalledWith("Defekt gesichert.");
    await userEvent.setup().click(within(line()).getByRole("button", { name: /^Rückgängig/ }));
    expect(revert).toHaveBeenCalledWith("alt");
    await waitFor(() => expect(line().textContent).toBe(""));
    await waitFor(() => expect(announce).toHaveBeenCalledWith("Zurückgesetzt."));
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it("US-QS-32 · P-10 an undo that the server refuses says nothing as done: the refusal shows where the write came from", async () => {
    const announce = vi.fn();
    const api: Api = { announce, buffer: vi.fn(), note: null };
    render(
      <Context.Provider value={api}>
        <Item revert={vi.fn(async () => false)} />
      </Context.Provider>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Ändern" }));
    await userEvent.setup().click(within(line()).getByRole("button", { name: /^Rückgängig/ }));
    await waitFor(() => expect(line().textContent).toBe(""));
    expect(announce).not.toHaveBeenCalledWith("Zurückgesetzt.");
  });

  it("US-QS-32 · SG-FEED-03 the line goes away by itself after the undo window of 8 s (SG-FEED-03)", () => {
    vi.useFakeTimers();
    render(<Item revert={vi.fn(async () => true)} />);
    act(() => screen.getByRole("button", { name: "Ändern" }).click());
    expect(line().textContent).toBe("Neu: Defekt · Rückgängig");
    act(() => void vi.advanceTimersByTime(UNDO_MS - 1));
    expect(line().textContent).toBe("Neu: Defekt · Rückgängig");
    act(() => void vi.advanceTimersByTime(1));
    expect(line().textContent).toBe("");
    expect(UNDO_MS).toBe(8000);
  });

  it("US-QS-32 · F-0094 while a write runs the undo stays focusable (aria-disabled) and a tap does nothing", async () => {
    const revert = vi.fn(async () => true);
    render(<Item revert={revert} busy />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Ändern" }));
    const undo = within(line()).getByRole("button", { name: /^Rückgängig/ });
    expect(undo.getAttribute("aria-disabled")).toBe("true");
    await userEvent.setup().click(undo);
    expect(revert).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-FEED-03 the undo never takes the focus from the control that caused the change (keepFocus, issue 2536)", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    const change = screen.getByRole("button", { name: "Ändern" });
    change.focus();
    act(() => change.click());
    expect(document.activeElement).toBe(change);
  });
});

describe("US-QS-32 · a repeated change replays the highlight", () => {
  it("US-QS-32 · a second change of the same item replaces the first and plays the highlight again", async () => {
    render(<Item revert={vi.fn(async () => true)} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Ändern" }));
    const first = line();
    await user.click(screen.getByRole("button", { name: "Ändern" }));
    // A new key on the line mounts a new element, so the animation plays again.
    expect(line()).not.toBe(first);
    expect(line().textContent).toBe("Neu: Defekt · Rückgängig");
  });
});
