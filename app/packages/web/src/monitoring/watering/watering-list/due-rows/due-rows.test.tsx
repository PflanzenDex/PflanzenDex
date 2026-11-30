// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WateringDueRow } from "../../../api/reminders-api";
import { Rows } from "./due-rows";

afterEach(cleanup);

const row: WateringDueRow = {
  specimenId: "s1",
  name: "Echte Aloe – Zweiter Ableger",
  intervalDays: 42,
  lastWateredOn: null,
  daysSince: 0,
};

const classesOf = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(" ");

const show = () =>
  render(
    <MemoryRouter>
      <Rows
        rows={[row]}
        held={new Map()}
        busy={false}
        water={vi.fn()}
        undoPlant={vi.fn()}
        bulk={null}
      />
    </MemoryRouter>,
  );

// US-QS-15 (issue 1903, SG-TYPE-04, SG-TYPE-05): at 200 % text a due row keeps its name readable. Since US-QS-18 (issue 2434) the
// row has the round check at its leading edge and no button at its trailing edge: the check keeps its 44 px, the text takes the
// rest of the row and the row never wraps, so the name cannot be squeezed to one letter per line by a button below or beside it.
describe("US-QS-15 a due watering row keeps its name beside the round check at 200 % text (issue 1903)", () => {
  const swipeRow = () => screen.getByText(row.name).closest("[data-swipe-row]");

  it("US-QS-15 · US-QS-18 the round check keeps its size at the leading edge and the text column takes the rest of the row, without wrapping", () => {
    show();
    const check = screen.getByRole("button", { name: `${row.name} als gegossen eintragen` });
    expect(swipeRow()?.firstElementChild).toBe(check);
    expect(classesOf(check)).toEqual(expect.arrayContaining(["size-11", "shrink-0"]));
    const text = screen.getByText(row.name).parentElement;
    expect(classesOf(text)).toEqual(expect.arrayContaining(["min-w-0", "flex-1"]));
    expect(classesOf(swipeRow())).not.toContain("flex-wrap");
  });

  it("US-QS-15 the name breaks at a syllable with a hyphen when one word is wider than the column", () => {
    show();
    const name = screen.getByText(row.name);
    expect(classesOf(name)).toEqual(expect.arrayContaining(["break-words", "hyphens-auto"]));
    expect(classesOf(swipeRow())).toContain("[overflow-wrap:anywhere]");
  });

  it("US-QS-18 the row has no button 'Gegossen' and no checkbox outside the selection mode", () => {
    show();
    expect(screen.queryByText("Gegossen")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("US-QS-18 a held row keeps the place of the round check with a done mark, so the name does not move", () => {
    render(
      <MemoryRouter>
        <Rows
          rows={[row]}
          held={
            new Map([
              [
                row.specimenId,
                {
                  key: row.specimenId,
                  group: "plant:s1",
                  item: row,
                  index: 0,
                  result: "Gegossen",
                  undoable: true,
                },
              ],
            ])
          }
          busy={false}
          water={vi.fn()}
          undoPlant={vi.fn()}
          bulk={null}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: /als gegossen eintragen/ })).toBeNull();
    const name = screen.getByText(row.name);
    expect(name.previousElementSibling?.getAttribute("aria-hidden")).toBe("true");
    expect(classesOf(name.previousElementSibling)).toContain("size-11");
    expect(screen.getByRole("button", { name: /Rückgängig/ })).toBeTruthy();
  });
});
