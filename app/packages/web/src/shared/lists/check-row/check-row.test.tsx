// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GroupedList } from "../grouped-list/grouped-list";
import { CheckRow } from "./check-row";

afterEach(cleanup);

/** A list in which the keeper chooses several plants, as the pick list of "Behandlung planen" does. */
function Choice(props: { plain?: boolean; onBlur?: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const toggle = (name: string) =>
    setChosen((cur) => (cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]));
  return (
    <GroupedList label="Pflanzen" level={2}>
      {["Aloe", "Efeu"].map((name) => (
        <CheckRow
          key={name}
          title={name}
          meta={name === "Aloe" ? "Bad" : undefined}
          plain={props.plain}
          checked={chosen.includes(name)}
          onChange={() => toggle(name)}
          onBlur={props.onBlur}
        />
      ))}
    </GroupedList>
  );
}

/** The check mark of a row: the icon that is drawn at its trailing edge. */
const markOf = (row: HTMLElement) => row.querySelector("svg[aria-hidden='true']");

describe("US-QS-32 · SG-CTRL-02 a list in which the keeper chooses several entries shows a check mark on each chosen row", () => {
  it("US-QS-32 · SG-CTRL-02 the row is the label of a real checkbox that carries the name, so the whole row is the target", async () => {
    render(<Choice />);
    const box = screen.getByRole("checkbox", { name: /Aloe/ }) as HTMLInputElement;
    const row = box.closest("label") as HTMLElement;
    expect(row.textContent).toContain("Bad");
    // The box lies over the whole row and is invisible: a click anywhere on the row turns it (SG-TOUCH-02).
    expect(box.className).toContain("absolute");
    expect(box.className).toContain("inset-0");
    expect(box.className).toContain("appearance-none");
    expect(box.checked).toBe(false);
    await userEvent.click(row);
    expect(box.checked).toBe(true);
    await userEvent.click(row);
    expect(box.checked).toBe(false);
  });

  it("US-QS-32 · SG-CTRL-02 only a chosen row shows its check mark, at the trailing edge; the room of the mark is kept on every row", async () => {
    render(<Choice />);
    const aloe = screen.getByRole("checkbox", { name: /Aloe/ }).closest("label") as HTMLElement;
    const efeu = screen.getByRole("checkbox", { name: /Efeu/ }).closest("label") as HTMLElement;
    // The mark is in the row of both; its visibility follows the state of the box with a CSS state (a chosen row only).
    for (const row of [aloe, efeu]) {
      const mark = markOf(row);
      expect(mark).not.toBeNull();
      expect(mark?.getAttribute("class")).toContain("opacity-0");
      expect(mark?.getAttribute("class")).toContain("group-has-[:checked]:opacity-100");
      expect(row.className).toContain("group");
      // The mark is the last element of the text line: the trailing edge.
      expect(mark?.parentElement?.lastElementChild).toBe(mark);
    }
    await userEvent.click(aloe);
    expect((screen.getByRole("checkbox", { name: /Aloe/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: /Efeu/ }) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it("US-QS-32 · SG-CTRL-02 the mark is never the only cue: the checkbox says checked, and the mark itself is hidden from a screen reader", async () => {
    render(<Choice />);
    await userEvent.click(screen.getByRole("checkbox", { name: /Efeu/ }));
    expect(screen.getByRole("checkbox", { name: /Efeu/ }).getAttribute("aria-invalid")).toBeNull();
    expect((screen.getByRole("checkbox", { name: /Efeu/ }) as HTMLInputElement).checked).toBe(true);
    for (const box of screen.getAllByRole("checkbox"))
      expect(markOf(box.closest("label") as HTMLElement)?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-QS-32 · SG-LIST-03 a row has the thumbnail of an object row; a plain row of facts has none; the rows of a group are list items", () => {
    const { unmount } = render(<Choice />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const row = screen.getByRole("checkbox", { name: /Aloe/ }).closest("label") as HTMLElement;
    expect(row.querySelector("[class*='size-[56px]']")).not.toBeNull();
    unmount();
    render(<Choice plain />);
    const plain = screen.getByRole("checkbox", { name: /Aloe/ }).closest("label") as HTMLElement;
    expect(plain.querySelector("[class*='size-[56px]']")).toBeNull();
  });

  it("US-QS-32 · SG-LIST-01 the name and the meta line break inside the row, so at 200 % text nothing widens the list sideways", () => {
    render(<Choice />);
    const row = screen.getByRole("checkbox", { name: /Aloe/ }).closest("label") as HTMLElement;
    expect(row.className).toContain("min-w-0");
    expect(row.className).toContain("[&>span]:min-w-0");
    expect(screen.getByText("Aloe").className).toContain("break-words");
    expect(screen.getByText("Bad").className).toContain("break-words");
  });

  it("US-QS-32 · SG-TYPE-02 the name is regular Body as in the rows of the Sammlung, and a space parts it from the meta line", () => {
    render(<Choice />);
    const name = screen.getByText("Aloe");
    expect(name.className).not.toContain("font-semibold");
    expect(name.className).toContain("hyphens-auto");
    expect((name.closest("label") as HTMLElement).textContent).toBe("Aloe Bad");
  });

  it("US-QS-15 · SG-TYPE-05 the check mark is 24 px at any text size, so the name keeps the room at 200 % text", () => {
    render(<Choice />);
    const row = screen.getByRole("checkbox", { name: /Aloe/ }).closest("label") as HTMLElement;
    expect(markOf(row)?.getAttribute("class")).toContain("size-[24px]");
  });

  it("US-QS-32 · SG-TOUCH-01 the row is at least 44 px high and the focus ring of its box lies inside the row", () => {
    render(<Choice />);
    const box = screen.getByRole("checkbox", { name: /Aloe/ });
    const row = box.closest("label") as HTMLElement;
    // min-h-14 is 56 px, the height of the thumbnail row; the box fills the row, so its inset ring is the row's (WCAG 2.4.7).
    expect(row.className).toContain("min-h-14");
    expect(box.className).toContain("focus-visible:ring-inset");
    expect(box.className).toContain("focus-visible:ring-offset-0");
    // The classes of the plain box (20 px, offset ring) are merged away: the box is as big as the row.
    expect(box.className).not.toContain("size-5");
    expect(box.className).not.toContain("focus-visible:ring-offset-2");
  });

  it("US-QS-32 · SG-SHAPE-08 the row of a group starts its text 16 px inside, after a thumbnail at 72 px", () => {
    const { unmount } = render(<Choice />);
    const thumbed = screen.getByRole("checkbox", { name: /Aloe/ }).closest("label") as HTMLElement;
    // 8 px before the 56 px thumbnail and 8 px after it.
    expect(thumbed.className.split(" ")).toContain("pl-2");
    expect(thumbed.querySelector("span > span")?.className.split(" ")).toContain("gap-2");
    expect(thumbed.closest("li")?.className).toContain("before:left-[72px]");
    unmount();
    render(<Choice plain />);
    const plain = screen.getByRole("checkbox", { name: /Aloe/ }).closest("label") as HTMLElement;
    expect(plain.className.split(" ")).toContain("pl-4");
    expect(plain.closest("li")?.className).not.toContain("before:left-[72px]");
  });

  it("US-QS-32 · P-10 a refused choice names the box invalid, and its outline lies inside the row", () => {
    render(
      <GroupedList label="Pflanzen" level={2}>
        <CheckRow title="Aloe" checked={false} invalid onChange={() => undefined} />
      </GroupedList>,
    );
    const box = screen.getByRole("checkbox", { name: /Aloe/ });
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(box.className).toContain("aria-invalid:outline-offset-[-2px]");
  });

  it("US-QS-32 the box hands its blur to the form, as a field of a form needs", async () => {
    const blur = vi.fn();
    render(<Choice onBlur={blur} />);
    const box = screen.getByRole("checkbox", { name: /Aloe/ });
    await userEvent.click(box);
    await userEvent.tab();
    expect(blur).toHaveBeenCalled();
  });

  it("US-QS-32 a bare row stands in a host that wraps it: no list item of its own", () => {
    render(
      <ul>
        <li>
          <CheckRow bare title="Aloe" checked={false} onChange={() => undefined} />
        </li>
      </ul>,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: /Aloe/ })).toBeTruthy();
  });
});
