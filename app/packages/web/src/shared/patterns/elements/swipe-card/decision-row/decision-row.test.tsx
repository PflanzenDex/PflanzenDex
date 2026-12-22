// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { classesOf, isFilled, isPlain, isTinted } from "@/shared/ui/button.roles";
import { DecisionRow } from "./decision-row";

// US-QS-15, US-ENT-01, US-ENT-04, US-TAU-02 (SG-BTN-01, SG-BTN-07, SG-BTN-08, owner decision 2026-12-22, issue 3079): the
// one decision row of the two swipe decks. jsdom has no layout: the classes that set the height and the order are read here,
// the real boxes (113 px, 24 px gap) by the deck-fit plays.

afterEach(cleanup);

const YES = { label: "Wünschen", onClick: () => undefined };
const NO = { label: "Kein Interesse", onClick: () => undefined };
const LATER = { label: "Später", onClick: () => undefined };
const setup = (extra: Partial<Parameters<typeof DecisionRow>[0]> = {}) =>
  render(<DecisionRow yes={YES} no={NO} later={LATER} {...extra} />);
const buttons = () => screen.getAllByRole("button");
const named = (name: string) => screen.getByRole("button", { name });
const rowOf = (name: string) => named(name).closest("[data-decision-row]") as HTMLElement;

describe("US-QS-15 · US-ENT-01 the decision row of a deck: Yes first and full width, No and Later side by side below", () => {
  it("US-QS-15 SG-BTN-08 the DOM order, which is the tab order, is the visual order: Yes, No, Later", () => {
    setup();
    expect(buttons().map((b) => b.textContent)).toEqual(["Wünschen", "Kein Interesse", "Später"]);
    const [yes, no, later] = buttons() as [HTMLElement, HTMLElement, HTMLElement];
    // Yes is a child of the column of the row; No and Later share one wrapping line of their own.
    expect(yes.parentElement).toBe(rowOf("Wünschen").lastElementChild);
    expect(no.parentElement).toBe(later.parentElement);
    expect(no.parentElement).not.toBe(yes.parentElement);
    expect(no.parentElement?.parentElement).toBe(yes.parentElement);
    expect(classesOf(no.parentElement as Element)).toContain("flex-wrap");
    expect(classesOf(yes.parentElement as Element)).toContain("flex-col");
  });

  it("US-ENT-01 SG-BTN-02 one filled action, the others are plain and tinted", () => {
    setup();
    expect(isFilled(named("Wünschen"))).toBe(true);
    expect(isPlain(named("Kein Interesse"))).toBe(true);
    expect(isTinted(named("Später"))).toBe(true);
    expect(buttons().filter(isFilled)).toHaveLength(1);
  });

  it("US-QS-15 SG-BTN-07 each button is 44 px high, not the 48 px of the touch size, and no label wraps", () => {
    setup();
    for (const button of buttons()) {
      expect(classesOf(button)).toContain("min-h-[44px]");
      expect(classesOf(button)).not.toContain("min-h-[48px]");
      expect(classesOf(button)).toContain("whitespace-nowrap");
    }
  });

  it("US-QS-15 the row adds up to 113 px: 1 px border, 8 px padding, two rows of 44 px and 8 px between them", () => {
    setup();
    const row = rowOf("Wünschen");
    expect(classesOf(row)).toContain("border-t");
    expect(classesOf(row)).toContain("py-2");
    expect(classesOf(row.lastElementChild as Element)).toContain("gap-2");
  });

  it("US-QS-14 SG-LIST-02 the row is pinned on the tab bar in a tall window and in the flow in a low one", () => {
    setup();
    const row = rowOf("Wünschen");
    expect(classesOf(row)).toContain("tall-window:sticky");
    expect(classesOf(row)).toContain("tall-window:bottom-[var(--bar-height,0px)]");
    expect(classesOf(row)).not.toContain("sticky");
    expect(classesOf(row)).toContain("shrink-0");
    expect(classesOf(row)).toContain("bg-background");
    expect(row.className).not.toContain("3.5rem");
    expect(row.className).not.toContain("--bar-clearance");
    expect(row.className).not.toContain("tall-window:mb-20");
  });

  it("US-TAU-02 a button can carry a fuller accessible name than its label", () => {
    setup({
      yes: { ...YES, label: "Anfragen", name: "Anfragen: Echte Aloe von Ben" },
    });
    expect(named("Anfragen: Echte Aloe von Ben").textContent).toBe("Anfragen");
  });

  it("US-TAU-02 while the deck writes every button is inactive and a press does nothing", async () => {
    const onClick = vi.fn();
    setup({ disabled: true, yes: { ...YES, onClick }, no: { ...NO, onClick } });
    for (const button of buttons()) expect((button as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(named("Wünschen"));
    await userEvent.click(named("Kein Interesse"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("US-ENT-01 a press on a button answers with that button's action", async () => {
    const [yes, no, later] = [vi.fn(), vi.fn(), vi.fn()];
    setup({
      yes: { ...YES, onClick: yes },
      no: { ...NO, onClick: no },
      later: { ...LATER, onClick: later },
    });
    await userEvent.click(named("Später"));
    expect([yes.mock.calls.length, no.mock.calls.length, later.mock.calls.length]).toEqual([
      0, 0, 1,
    ]);
  });

  it("US-TAU-02 issue 3002 the error of the deck stands above the row inside the pinned element and takes no height of the row", () => {
    setup({ notice: <div role="alert">Das hat nicht geklappt.</div> });
    const alert = screen.getByRole("alert");
    const holder = alert.parentElement as HTMLElement;
    expect(holder.parentElement).toBe(rowOf("Wünschen"));
    expect(classesOf(holder)).toContain("absolute");
    expect(classesOf(holder)).toContain("bottom-full");
    // Above the buttons in the DOM, as it stands above them.
    expect(
      alert.compareDocumentPosition(named("Wünschen")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("US-TAU-02 without an error there is no holder above the row", () => {
    setup();
    expect(rowOf("Wünschen").children).toHaveLength(1);
  });
});
