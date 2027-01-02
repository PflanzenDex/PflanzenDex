// @vitest-environment jsdom
import { cleanup, fireEvent, render as renderBare, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import type { TreatmentListRow } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  finger,
  setReducedMotion,
  sizeRows,
} from "@/shared/patterns/elements/swipe-row/swipe-row.test-helpers";
import { filledIn, hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import { Row } from "./treatment-row";

/** A row is a link to the page of its treatment (US-BEH-01), so it renders inside a router. */
const render = (element: ReactElement) => renderBare(element, { wrapper: MemoryRouter });

// jsdom has no layout and the global setup answers "reduce motion" with yes: the swipe tests set both themselves.
beforeEach(() => {
  sizeRows(300);
  setReducedMotion(false);
});
afterEach(() => {
  cleanup();
  setViewportWidth(360);
});

const row: TreatmentListRow = {
  id: "t1",
  specimenId: "s1",
  specimenName: "Birkenfeige",
  reason: "Wollläuse",
  agent: "Neemöl",
  dueAt: "2026-11-17",
  status: { kind: "overdue", days: 3, text: "3 Tage überfällig" },
};

const classesOf = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(" ");

describe("US-QS-32 · SG-FMT-01 a treatment row says its due state once (issue 2151)", () => {
  it("US-QS-32 an overdue row shows the status chip and no due date beside it", () => {
    const { container } = render(<Row row={row} running={false} onDone={vi.fn()} />);
    expect(container.textContent).not.toContain("17.11.2026");
  });

  it("US-QS-32 a later row carries its due date in the chip, once", () => {
    const later = {
      ...row,
      dueAt: "2026-12-01",
      status: { kind: "later" as const, days: 14, text: "01.12.2026" },
    };
    const { container } = render(<Row row={later} running={false} onDone={vi.fn()} />);
    expect(container.textContent?.split("01.12.2026")).toHaveLength(2);
  });
});

/** The boxes of a row from the card inwards: the line that wraps, the group of check and text, its one line, the text. */
const boxesOfRow = () => {
  const card = screen.getByRole("heading", { name: "Birkenfeige" }).closest("[data-swipe-row]");
  const wrapping = card?.firstElementChild;
  const group = wrapping?.firstElementChild;
  const line = group?.firstElementChild;
  return { wrapping, group, line, text: line?.lastElementChild };
};

describe("US-QS-32 · US-QS-18 a treatment row keeps its name beside its check, and its undo wraps below (issue 2322, SG-LIST-03)", () => {
  it("US-QS-32 the row may wrap; check and text are one group that keeps 13 rem (rem, so it grows with the text), the check never wraps below the text", () => {
    render(<Row row={row} running={false} onDone={vi.fn()} />);
    const { wrapping, group, line, text } = boxesOfRow();
    expect(classesOf(wrapping)).toContain("flex-wrap");
    expect(classesOf(text)).toEqual(expect.arrayContaining(["min-w-0", "flex-1"]));
    expect(classesOf(group)).toEqual(expect.arrayContaining(["min-w-0", "grow", "basis-52"]));
    expect(classesOf(line)).not.toContain("flex-wrap");
    expect(line?.firstElementChild).toBe(
      screen.getByRole("button", { name: /als erledigt abhaken/ }),
    );
  });

  it("US-QS-32 the held row keeps its name beside 'Erledigt · Rückgängig', and the undo row is a shrink-0 action box", () => {
    render(
      <Row
        row={row}
        running={false}
        onDone={vi.fn()}

        held={{
          result: "Erledigt",
          subject: "Wollläuse bei Birkenfeige",
          busy: false,
          onUndo: vi.fn(),
        }}
      />,
    );
    const { wrapping, group } = boxesOfRow();
    expect(classesOf(wrapping)).toContain("flex-wrap");
    expect(classesOf(group)).toEqual(expect.arrayContaining(["min-w-0", "grow", "basis-52"]));
    const undoBox = screen.getByText("Erledigt").closest("p")?.parentElement;
    expect(classesOf(undoBox)).toEqual(
      expect.arrayContaining(["shrink-0", "ml-auto", "max-w-full"]),
    );
    expect(screen.getByRole("button", { name: /Rückgängig/ })).toBeTruthy();
  });
});

describe("US-QS-18 a treatment row has a round check and a swipe, no button 'Abhaken' (issue 2434)", () => {
  it("US-QS-18 · SG-BTN-01 the leading control is the round check with the name of the former button; no tinted button, no 'Abhaken' text", () => {
    const { container } = render(<Row row={row} running={false} onDone={vi.fn()} />);
    const check = screen.getByRole("button", {
      name: "Wollläuse bei Birkenfeige als erledigt abhaken",
    });
    expect(check.textContent).toBe("");
    expect(classesOf(check)).toContain("size-11");
    expect(isTinted(check)).toBe(false);
    expect(hasOwnBorder(check)).toBe(false);
    expect(screen.queryByText("Abhaken")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(filledIn(container)).toEqual([]);
  });

  it("US-QS-18 a tap on the check, Enter and Space each complete that one treatment", async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    render(<Row row={row} running={false} onDone={onDone} />);
    const check = screen.getByRole("button", { name: /als erledigt abhaken/ });
    await user.click(check);
    expect(onDone).toHaveBeenCalledTimes(1);
    check.focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onDone).toHaveBeenCalledTimes(3);
  });

  it("US-QS-18 a tap on the row outside the check completes nothing", async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    render(<Row row={row} running={false} onDone={onDone} />);
    await user.click(screen.getByRole("heading", { name: "Birkenfeige" }));
    await user.click(screen.getByText("3 Tage überfällig"));
    expect(onDone).not.toHaveBeenCalled();
  });

  it("US-QS-18 US-QS-32 a pressed check shows the write, stays focusable and takes no second press", async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    const view = render(<Row row={row} running={false} onDone={onDone} />);
    const check = screen.getByRole("button", { name: /als erledigt abhaken/ });
    await user.click(check);
    view.rerender(<Row row={row} running onDone={onDone} />);
    expect(check.getAttribute("aria-disabled")).toBe("true");
    expect((check as HTMLButtonElement).disabled).toBe(false);
    await user.click(check);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 a write that another row started shows nothing here and a press writes nothing", async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    render(<Row row={row} running onDone={onDone} />);
    const check = screen.getByRole("button", { name: /als erledigt abhaken/ });
    expect(check.getAttribute("aria-disabled")).toBeNull();
    expect(check.getAttribute("aria-busy")).toBeNull();
    await user.click(check);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("US-QS-18 a swipe past 40 % of the row completes the treatment, as the check does", () => {
    const onDone = vi.fn();
    render(<Row row={row} running={false} onDone={onDone} />);
    const swipeRow = screen
      .getByRole("heading", { name: "Birkenfeige" })
      .closest("[data-swipe-row]");
    finger.swipe(swipeRow as Element, 60, 220);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 a short swipe, a vertical one and one from the screen edge complete nothing", () => {
    const onDone = vi.fn();
    render(<Row row={row} running={false} onDone={onDone} />);
    const swipeRow = screen
      .getByRole("heading", { name: "Birkenfeige" })
      .closest("[data-swipe-row]") as Element;
    finger.swipe(swipeRow, 60, 150);
    finger.press(swipeRow, 100, 100);
    finger.move(swipeRow, 130, 250);
    finger.lift(swipeRow, 250, 400);
    finger.swipe(swipeRow, 8, 290);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("US-QS-18 a swipe while a write runs completes nothing", () => {
    const onDone = vi.fn();
    render(<Row row={row} running onDone={onDone} />);
    const swipeRow = screen
      .getByRole("heading", { name: "Birkenfeige" })
      .closest("[data-swipe-row]");
    finger.swipe(swipeRow as Element, 60, 220);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("US-QS-18 under reduced motion the row does not follow the finger and the swipe completes the same", () => {
    setReducedMotion(true);
    const onDone = vi.fn();
    render(<Row row={row} running={false} onDone={onDone} />);
    const swipeRow = screen
      .getByRole("heading", { name: "Birkenfeige" })
      .closest("[data-swipe-row]") as HTMLElement;
    finger.press(swipeRow, 60);
    finger.move(swipeRow, 160);
    expect(swipeRow.style.getPropertyValue("--row-x")).toBe("0px");
    finger.lift(swipeRow, 220);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 the held row has no check to press and takes no swipe: its undo is the next stop", () => {
    const onDone = vi.fn();
    render(
      <Row
        row={row}
        running={false}
        onDone={onDone}

        held={{
          result: "Erledigt",
          subject: "Wollläuse bei Birkenfeige",
          busy: false,
          onUndo: vi.fn(),
        }}
      />,
    );
    expect(screen.queryByRole("button", { name: /als erledigt abhaken/ })).toBeNull();
    const swipeRow = screen
      .getByRole("heading", { name: "Birkenfeige" })
      .closest("[data-swipe-row]");
    finger.swipe(swipeRow as Element, 60, 220);
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});

describe("US-QS-15 SG-TYPE-05 the line 'reason · agent' of a treatment row breaks only between its parts (issue 2640)", () => {
  const metaOf = (r: TreatmentListRow) => {
    setViewportWidth(360);
    render(<Row row={r} running={false} onDone={vi.fn()} />);
    return screen.getByRole("heading", { name: r.specimenName }).nextElementSibling as HTMLElement;
  };
  const partsOf = (line: HTMLElement) =>
    Array.from(line.querySelectorAll<HTMLElement>("[data-meta-part]"));

  it("US-QS-15 at 360 px the reason and the agent are one part each, and the text of the line is the same", () => {
    const line = metaOf(row);
    expect(partsOf(line).map((p) => plain(p.textContent))).toEqual(["Wollläuse ·", "Neemöl"]);
    expect(plain(line.textContent)).toBe("Wollläuse · Neemöl");
    expect(classesOf(line)).toEqual(expect.arrayContaining(["text-sm", "text-muted-foreground"]));
  });

  it("US-QS-15 a treatment without an agent reads 'kein Mittel' as its own part", () => {
    const line = metaOf({ ...row, agent: null });
    expect(partsOf(line).map((p) => plain(p.textContent))).toEqual(["Wollläuse ·", "kein Mittel"]);
    expect(plain(line.textContent)).toBe("Wollläuse · kein Mittel");
  });
});

describe("US-BEH-01 · SG-NAV-04 the text of an open treatment row leads to its page", () => {
  const Address = () => <output>{useLocation().pathname}</output>;
  const inRoutes = (element: ReactElement) =>
    renderBare(
      <MemoryRouter>
        <Routes>
          <Route path="*" element={element} />
        </Routes>
        <Address />
      </MemoryRouter>,
    );
  const removedHeld = {
    result: "Gelöscht",
    subject: "Wollläuse bei Birkenfeige",
    busy: false,
    removed: true,
    onUndo: vi.fn(),
  };

  it("US-BEH-01 a tap on the name opens the address of the treatment and ticks nothing off", async () => {
    const onDone = vi.fn();
    const user = userEvent.setup();
    inRoutes(<Row row={row} running={false} onDone={onDone} />);
    await user.click(screen.getByRole("heading", { name: "Birkenfeige" }));
    expect(screen.getByRole("status").textContent).toBe("/today/treatments/t1");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("US-BEH-01 a swipe over the text completes and does not follow the link", () => {
    const onDone = vi.fn();
    inRoutes(<Row row={row} running={false} onDone={onDone} />);
    const heading = screen.getByRole("heading", { name: "Birkenfeige" });
    finger.swipe(heading, 60, 220);
    fireEvent.click(heading);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("/");
  });

  it("US-BEH-01 a deleted row says 'Gelöscht' with its undo, without check mark and without link", () => {
    const { container } = render(
      <Row row={row} running={false} onDone={vi.fn()} held={removedHeld} />,
    );
    expect(screen.getByText("Gelöscht")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(container.querySelector("[data-swipe-row] svg.lucide-check")).toBeNull();
  });
});
