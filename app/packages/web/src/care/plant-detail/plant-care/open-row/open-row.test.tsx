// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TreatmentListRow } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  finger,
  setReducedMotion,
  sizeRows,
} from "@/shared/patterns/elements/swipe-row/swipe-row.test-helpers";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { OpenRow } from "./open-row";

const row: TreatmentListRow = {
  id: "t1",
  specimenId: "s1",
  specimenName: "Aloe",
  reason: "Neem",
  agent: null,
  dueAt: "2026-11-17",
  status: { kind: "overdue", days: 3, text: "3 Tage überfällig" },
};

// jsdom has no layout and the global setup answers "reduce motion" with yes: the swipe tests set both themselves.
beforeEach(() => {
  sizeRows(300);
  setReducedMotion(false);
});
afterEach(() => {
  cleanup();
  setViewportWidth(360);
});

const swipeRow = () => screen.getByText("Neem").closest("[data-swipe-row]") as HTMLElement;

describe("US-QS-18 · US-BEH-02 an open treatment in the care part of a plant has a round check and a swipe (issue 2434)", () => {
  it("US-QS-18 the leading control is the round check with the name of the former button, and no button 'Abhaken' is left", () => {
    render(<OpenRow row={row} busy={false} onDone={vi.fn()} />);
    const check = screen.getByRole("button", { name: "Neem bei Aloe als erledigt abhaken" });
    expect(check.textContent).toBe("");
    expect((check.getAttribute("class") ?? "").split(" ")).toContain("size-11");
    // The row holds one line (`ControlRow`); the check leads it.
    expect(swipeRow().firstElementChild?.firstElementChild).toBe(check);
    expect(screen.queryByText("Abhaken")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("US-QS-32 · SG-FMT-01 · #2151 the row says its due state in words and no due date beside it", () => {
    const { container } = render(<OpenRow row={row} busy={false} onDone={vi.fn()} />);
    expect(container.textContent).not.toContain("17.11.2026");
    expect(container.textContent).not.toContain("Fällig am");
  });

  it("US-QS-32 · SG-COPY-03 · #1882 an overdue treatment reads '10 Tage überfällig', like on Überblick and Heute", () => {
    const overdue = {
      ...row,
      status: { kind: "overdue" as const, days: 10, text: "überfällig seit 10 Tagen" },
    };
    const { container } = render(<OpenRow row={overdue} busy={false} onDone={vi.fn()} />);
    expect(container.textContent).toContain("10\u00a0Tage überfällig");
    expect(container.textContent).not.toContain("überfällig seit");
  });

  it("US-QS-18 a tap on the check and Enter tick the treatment off; a tap on the row does not", async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    render(<OpenRow row={row} busy={false} onDone={onDone} />);
    await user.click(screen.getByText("Neem"));
    expect(onDone).not.toHaveBeenCalled();
    const check = screen.getByRole("button", { name: /als erledigt abhaken/ });
    await user.click(check);
    check.focus();
    await user.keyboard("{Enter}");
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it("US-QS-18 a swipe past 40 % of the row ticks it off, a short one writes nothing", () => {
    const onDone = vi.fn();
    render(<OpenRow row={row} busy={false} onDone={onDone} />);
    finger.swipe(swipeRow(), 60, 150);
    expect(onDone).not.toHaveBeenCalled();
    finger.swipe(swipeRow(), 60, 220);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 US-QS-32 a pressed check shows the write and takes no second press or swipe", async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    const view = render(<OpenRow row={row} busy={false} onDone={onDone} />);
    const check = screen.getByRole("button", { name: /als erledigt abhaken/ });
    await user.click(check);
    view.rerender(<OpenRow row={row} busy onDone={onDone} />);
    expect(check.getAttribute("aria-disabled")).toBe("true");
    expect(check.getAttribute("aria-busy")).toBe("true");
    await user.click(check);
    finger.swipe(swipeRow(), 60, 220);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 US-QS-32 a swipe shows the write on the check; a write that another row started shows nothing here", () => {
    const onDone = vi.fn();
    const view = render(<OpenRow row={row} busy={false} onDone={onDone} />);
    const check = () => screen.getByRole("button", { name: /als erledigt abhaken/ });
    view.rerender(<OpenRow row={row} busy onDone={onDone} />);
    expect(check().getAttribute("aria-disabled")).toBeNull();
    view.rerender(<OpenRow row={row} busy={false} onDone={onDone} />);
    finger.swipe(swipeRow(), 60, 220);
    view.rerender(<OpenRow row={row} busy onDone={onDone} />);
    expect(check().getAttribute("aria-busy")).toBe("true");
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 under reduced motion the row stays in its place and the swipe ticks it off the same", () => {
    setReducedMotion(true);
    const onDone = vi.fn();
    render(<OpenRow row={row} busy={false} onDone={onDone} />);
    finger.press(swipeRow(), 60);
    finger.move(swipeRow(), 160);
    expect(swipeRow().style.getPropertyValue("--row-x")).toBe("0px");
    finger.lift(swipeRow(), 220);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
