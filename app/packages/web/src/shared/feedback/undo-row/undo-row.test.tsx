// @vitest-environment jsdom
import { createRef, useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { UndoRow } from "./undo-row";

afterEach(() => {
  cleanup();
});

describe("US-QS-32 UndoRow shows the result in place with its undo", () => {
  it("US-QS-32 reads '<result> · Rückgängig' while the undo is open", () => {
    render(<UndoRow result="Erledigt" subject="Gießen bei Aloe" onUndo={() => undefined} />);
    expect(screen.getByText("Erledigt").textContent).toBe("Erledigt");
    expect(screen.getByRole("button", { name: "Rückgängig: Gießen bei Aloe" }).textContent).toBe(
      "Rückgängig",
    );
    expect(document.querySelector("p")?.textContent).toBe("Erledigt · Rückgängig");
  });

  it("US-QS-32 without an undo it reads the result only (a bulk write shows its undo on one row)", () => {
    render(<UndoRow result="Gegossen" subject="Ficus" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.querySelector("p")?.textContent).toBe("Gegossen");
  });

  it("US-QS-32 the undo is a real button with a 44 px hit area and the visible word in its name", () => {
    render(<UndoRow result="Umgestellt" subject="Vier Pflanzen" onUndo={() => undefined} />);
    const undo = screen.getByRole("button", { name: /^Rückgängig/ });
    expect(undo.tagName).toBe("BUTTON");
    expect(undo.getAttribute("type")).toBe("button");
    expect(undo.className).toContain("min-h-[44px]");
    expect(undo.className).toContain("min-w-[44px]");
  });

  it("US-QS-32 a tap on the undo calls it once", async () => {
    const onUndo = vi.fn();
    render(<UndoRow result="Gegossen" subject="Ficus" onUndo={onUndo} />);
    await userEvent.click(screen.getByRole("button", { name: "Rückgängig: Ficus" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 while the undo runs it is aria-disabled, not disabled, and a second tap does nothing", async () => {
    const onUndo = vi.fn();
    const row = (busy: boolean) => (
      <UndoRow result="Gegossen" subject="Ficus" onUndo={onUndo} busy={busy} />
    );
    const view = render(row(false));
    const undo = screen.getByRole("button", { name: "Rückgängig: Ficus" });
    await userEvent.click(undo);
    view.rerender(row(true));
    expect(undo.getAttribute("aria-disabled")).toBe("true");
    expect(undo.getAttribute("aria-busy")).toBe("true");
    expect(undo.hasAttribute("disabled")).toBe(false);
    await userEvent.click(undo);
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 when the row turns into the undo row, the undo takes the focus if nothing else has it (no focus loss)", () => {
    render(<UndoRow result="Erledigt" subject="Gießen bei Aloe" onUndo={() => undefined} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Rückgängig/ }));
  });

  it("US-QS-32 the undo row does not take a focus another control already holds", () => {
    // The same root element in both renders, so the input is not remounted (and does not lose its focus).
    const { rerender } = render(
      <div>
        <input aria-label="Suche" />
      </div>,
    );
    const input = screen.getByRole("textbox", { name: "Suche" });
    input.focus();
    rerender(
      <div>
        <input aria-label="Suche" />
        <UndoRow result="Erledigt" subject="Aloe" onUndo={() => undefined} />
      </div>,
    );
    expect(document.activeElement).toBe(input);
  });
});

describe("US-QS-32 · SG-FEED-03 · SG-TYPE-05 · p7 the undo row stays together at large text", () => {
  it("US-QS-32 · p7 the row wraps as a flex row: the result and the undo are two items of it, so 'Rückgängig' moves to the next line as a whole", () => {
    render(<UndoRow result="„Aloe“ archiviert" subject="Aloe" onUndo={() => undefined} />);
    const row = document.querySelector("p") as HTMLElement;
    expect(row.className.split(" ")).toEqual(expect.arrayContaining(["flex", "flex-wrap"]));
    expect(row.children).toHaveLength(2);
  });

  it("US-QS-32 · SG-TYPE-05 · p7 the dot stays with the result and never starts a line: it is no-wrap and ends the first item", () => {
    render(<UndoRow result="„Aloe“ archiviert" subject="Aloe" onUndo={() => undefined} />);
    const first = (document.querySelector("p") as HTMLElement).children[0] as HTMLElement;
    const dot = first.querySelector("span.whitespace-nowrap") as HTMLElement;
    expect(dot.textContent).toBe(" ·");
    expect(first.lastElementChild).toBe(dot);
    expect(screen.getByText("„Aloe“ archiviert").className).toContain("font-semibold");
    // The text of the row still reads "<result> · Rückgängig" (a space between the items, which a flex row does not draw).
    expect((document.querySelector("p") as HTMLElement).textContent).toBe(
      "„Aloe“ archiviert · Rückgängig",
    );
  });

  it("US-QS-32 · p7 the button's own 8 px of padding do not indent 'Rückgängig' when it wraps: its margin takes them back, so the word stands flush with the line above", () => {
    render(<UndoRow result="Erledigt" subject="Aloe" onUndo={() => undefined} />);
    const undo = screen.getByRole("button", { name: /^Rückgängig/ });
    expect(undo.className.split(" ")).toContain("-ml-2");
    // The 44 px hit area stays (WCAG 2.5.8).
    expect(undo.className).toContain("min-h-[44px]");
  });

  it("US-QS-32 a row without an undo is the result alone, with no dot", () => {
    render(<UndoRow result="Gegossen" subject="Ficus" />);
    const result = screen.getByText("Gegossen");
    expect(result.textContent).toBe("Gegossen");
  });
});

describe("US-QS-15 · US-QS-32 · SG-FEED-05 the undo row of a control that stays (issues 2462, 2536)", () => {
  it("US-QS-32 the undo takes the focus from the control that caused the change (`from`), which stays on the page", () => {
    const from = createRef<HTMLButtonElement>();
    const { rerender } = render(
      <div>
        <button ref={from} type="button">
          Gießen
        </button>
      </div>,
    );
    from.current?.focus();
    rerender(
      <div>
        <button ref={from} type="button">
          Gießen
        </button>
        <UndoRow result="Gegossen heute" subject="Aloe" from={from} onUndo={() => undefined} />
      </div>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Rückgängig/ }));
  });

  it("US-QS-32 the undo does not take the focus from `from` when another control holds it", () => {
    const from = createRef<HTMLButtonElement>();
    const { rerender } = render(
      <div>
        <button ref={from} type="button">
          Gießen
        </button>
        <input aria-label="Suche" />
      </div>,
    );
    const input = screen.getByRole("textbox", { name: "Suche" });
    input.focus();
    rerender(
      <div>
        <button ref={from} type="button">
          Gießen
        </button>
        <input aria-label="Suche" />
        <UndoRow result="Gegossen heute" subject="Aloe" from={from} onUndo={() => undefined} />
      </div>,
    );
    expect(document.activeElement).toBe(input);
  });

  it("US-QS-15 · issue 2536 `keepFocus` wins over `from`: the control that caused the change keeps the focus", () => {
    const from = createRef<HTMLButtonElement>();
    const { rerender } = render(
      <div>
        <button ref={from} type="button">
          Gießen
        </button>
      </div>,
    );
    from.current?.focus();
    rerender(
      <div>
        <button ref={from} type="button">
          Gießen
        </button>
        <UndoRow
          result="Gegossen heute"
          subject="Aloe"
          from={from}
          keepFocus
          onUndo={() => undefined}
        />
      </div>,
    );
    expect(document.activeElement).toBe(from.current);
  });

  it("US-QS-15 · issue 2536 with `keepFocus` the undo row never takes the focus: the control that caused the change keeps it", () => {
    const { rerender } = render(
      <div>
        <button type="button">Gießen</button>
      </div>,
    );
    const control = screen.getByRole("button", { name: "Gießen" });
    control.focus();
    rerender(
      <div>
        <button type="button">Gießen</button>
        <UndoRow result="Gegossen heute" subject="Aloe" keepFocus onUndo={() => undefined} />
      </div>,
    );
    expect(document.activeElement).toBe(control);
  });

  it("US-QS-15 · issue 2536 with `keepFocus` it does not even take a focus that is lost to the body, and it moves no focus at all", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    render(<UndoRow result="Gegossen heute" subject="Aloe" keepFocus onUndo={() => undefined} />);
    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
    focus.mockRestore();
  });

  it("US-QS-15 · issue 2536 the undo with `keepFocus` is still a real button the keyboard reaches by Tab and presses by Enter", async () => {
    const onUndo = vi.fn();
    render(
      <div>
        <button type="button">Gießen</button>
        <UndoRow result="Gegossen heute" subject="Aloe" keepFocus onUndo={onUndo} />
      </div>,
    );
    screen.getByRole("button", { name: "Gießen" }).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rückgängig: Aloe" }));
    await userEvent.keyboard("{Enter}");
    expect(onUndo).toHaveBeenCalledOnce();
  });

  it("US-QS-15 · SG-FEED-04 · DS-69 the row is no live region of its own: the shared live region says the result once", () => {
    render(<UndoRow result="Gegossen heute" subject="Aloe" keepFocus onUndo={() => undefined} />);
    const row = screen.getByText("Gegossen heute").closest("p") as HTMLElement;
    expect(row.closest("[aria-live], [role=status], [role=alert]")).toBeNull();
  });
});

/** A list whose rows show an undo: the undo either leaves its row (`keep`) or takes the row with it. */
function Rows(props: { names: string[]; done: string; keep: boolean }) {
  const [names, setNames] = useState(props.names);
  const [done, setDone] = useState<string | null>(props.done);
  const undo = (name: string) => {
    setDone(null);
    if (!props.keep) setNames((now) => now.filter((n) => n !== name));
  };
  return (
    <main>
      <button type="button">Neu</button>
      <ul>
        {names.map((name) => (
          <li key={name}>
            <button type="button">{name} öffnen</button>
            {done === name && (
              <UndoRow result="Gegossen" subject={name} onUndo={() => undo(name)} />
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}

const focusedText = () => document.activeElement?.textContent;

describe("US-QS-15 · issue 3144 the focus stays at its place when 'Rückgängig' goes away", () => {
  const both = ["Aloe", "Ficus"];
  const undo = (name: string) => screen.getByRole("button", { name: `Rückgängig: ${name}` });

  it("US-QS-15 goes to the control of its row when the row stays", async () => {
    render(<Rows names={both} done="Ficus" keep />);
    expect(document.activeElement).toBe(undo("Ficus"));
    await userEvent.click(undo("Ficus"));
    expect(focusedText()).toBe("Ficus öffnen");
  });

  it("US-QS-15 goes to the row that took its place when the row leaves, and to the one before for the last row", async () => {
    const first = render(<Rows names={both} done="Aloe" keep={false} />);
    await userEvent.click(undo("Aloe"));
    expect(focusedText()).toBe("Ficus öffnen");
    first.unmount();
    render(<Rows names={both} done="Ficus" keep={false} />);
    await userEvent.click(undo("Ficus"));
    expect(focusedText()).toBe("Aloe öffnen");
  });

  it("US-QS-15 goes to the first control above when the list is empty, never to the body", async () => {
    render(<Rows names={["Aloe"]} done="Aloe" keep={false} />);
    await userEvent.click(undo("Aloe"));
    expect(focusedText()).toBe("Neu");
  });

  it("US-QS-15 takes no text field, whose focus would open the phone's keyboard, and nothing when the caller owns it", async () => {
    const row = (undo: boolean, ownsFocus: boolean) => (
      <main>
        <input aria-label="Suche" />
        {undo && (
          <UndoRow result="Gelöscht" subject="Aloe" onUndo={vi.fn()} ownsFocus={ownsFocus} />
        )}
        <button type="button">Weiter</button>
      </main>
    );
    const { rerender } = render(row(true, false));
    rerender(row(false, false));
    await Promise.resolve();
    expect(focusedText()).toBe("Weiter");
    rerender(<main />);
    const owned = render(row(true, true));
    owned.rerender(row(false, true));
    await Promise.resolve();
    expect(document.activeElement).toBe(document.body);
  });

  it("US-QS-15 leaves the focus alone when the undo did not hold it", async () => {
    const { rerender } = render(<UndoRow result="Gegossen" subject="Aloe" onUndo={vi.fn()} />);
    (document.activeElement as HTMLElement).blur();
    rerender(<UndoRow result="Gegossen" subject="Aloe" />);
    await Promise.resolve();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("US-QS-30 an undo that writes at once", () => {
  afterEach(() => vi.restoreAllMocks());

  it("US-QS-30 · offline the undo does nothing, keeps its row and says why on its own line", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onUndo = vi.fn();
    render(<UndoRow result="Entfernt" subject="Blatt" onUndo={onUndo} needsNetwork />);
    const undo = screen.getByRole("button", { name: "Rückgängig: Blatt" });
    await userEvent.click(undo);
    expect(onUndo).not.toHaveBeenCalled();
    expect(undo.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(undo.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Du bist offline. Das geht erst wieder mit Verbindung.");
    expect(reason?.className).toContain("basis-full");
    expect(screen.getByText("Entfernt")).toBeTruthy();
  });

  it("US-QS-30 · online again the undo runs without a reload", async () => {
    const state = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onUndo = vi.fn();
    render(<UndoRow result="Entfernt" subject="Blatt" onUndo={onUndo} needsNetwork />);
    state.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    await userEvent.click(screen.getByRole("button", { name: "Rückgängig: Blatt" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 · an undo without needsNetwork stays active offline (buffered writes, DS-11)", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onUndo = vi.fn();
    render(<UndoRow result="Gegossen" subject="Ficus" onUndo={onUndo} />);
    await userEvent.click(screen.getByRole("button", { name: "Rückgängig: Ficus" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 · inside a group the reason stands once, the group's line, not a second one in the row", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    render(
      <NetworkSlot>
        <UndoRow result="Entfernt" subject="Code" onUndo={() => undefined} needsNetwork />
      </NetworkSlot>,
    );
    const reasons = screen.getAllByText("Du bist offline. Das geht erst wieder mit Verbindung.");
    expect(reasons).toHaveLength(1);
    const undo = screen.getByRole("button", { name: "Rückgängig: Code" });
    expect(undo.getAttribute("aria-disabled")).toBe("true");
    expect(undo.getAttribute("aria-describedby")).toBe(reasons[0]?.id);
  });
});
