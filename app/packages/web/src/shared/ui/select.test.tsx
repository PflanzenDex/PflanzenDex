// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Select } from "./select";

afterEach(cleanup);

const options = (
  <>
    <option value="">Bitte wählen</option>
    <option value="1">Zone 1</option>
    <option value="2">Zone 2</option>
  </>
);

describe("Select (US-QS-07, ADR 0007, DS-15, DS-38)", () => {
  it("US-QS-07 · ADR 0007 is a native select with its options and a name", () => {
    render(<Select aria-label="Lichtzone">{options}</Select>);
    expect(screen.getByRole("combobox", { name: "Lichtzone" })).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("US-QS-07 · ADR 0007 reports the chosen value to the caller", async () => {
    const onChange = vi.fn();
    render(
      <Select aria-label="Lichtzone" onChange={onChange}>
        {options}
      </Select>,
    );
    await userEvent.selectOptions(screen.getByLabelText("Lichtzone"), "2");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText("Lichtzone") as HTMLSelectElement).value).toBe("2");
    fireEvent.change(screen.getByLabelText("Lichtzone"), { target: { value: "1" } });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("US-QS-07 · DS-36 forwards the ref and merges caller classes last", () => {
    const ref = createRef<HTMLSelectElement>();
    render(
      <Select ref={ref} aria-label="Lichtzone" className="h-20">
        {options}
      </Select>,
    );
    expect(ref.current).toBe(screen.getByLabelText("Lichtzone"));
    expect(ref.current?.className).toContain("h-20");
  });

  it("US-QS-07 · DS-38 an invalid select is exposed with aria-invalid and its error text", () => {
    render(
      <>
        <Select aria-label="Lichtzone" invalid aria-describedby="e">
          {options}
        </Select>
        <p id="e">Bitte wählen.</p>
      </>,
    );
    const el = screen.getByLabelText("Lichtzone");
    expect(el.getAttribute("aria-invalid")).toBe("true");
    expect(el.getAttribute("aria-describedby")).toBe("e");
  });

  it("US-QS-07 · DS-39 a disabled select cannot be changed", () => {
    render(
      <Select aria-label="Lichtzone" disabled>
        {options}
      </Select>,
    );
    expect((screen.getByLabelText("Lichtzone") as HTMLSelectElement).disabled).toBe(true);
  });

  it("US-QS-07 · DS-15 keeps a 44 px hit area, 16 px text on phone and the focus ring", () => {
    render(<Select aria-label="Lichtzone">{options}</Select>);
    const cls = screen.getByLabelText("Lichtzone").className;
    expect(cls).toContain("min-h-[44px]");
    expect(cls).toContain("text-base");
    expect(cls).toContain("focus-visible:ring-2");
  });
});

describe("US-QS-32 · issue 1960 a value that does not fit", () => {
  it("US-QS-32 · issue 1960 the select stays on one line and ends a value that does not fit with an ellipsis", () => {
    render(<Select aria-label="Lichtzone">{options}</Select>);
    const classes = screen.getByLabelText("Lichtzone").className.split(" ");
    // `truncate` is overflow hidden, text-overflow ellipsis and no wrapping: the value is never cut mid-letter.
    expect(classes).toContain("truncate");
  });

  it("US-QS-32 · issue 1960 a caller's class does not drop the ellipsis", () => {
    render(
      <Select aria-label="Lichtzone" className="w-36 shrink-0">
        {options}
      </Select>,
    );
    expect(screen.getByLabelText("Lichtzone").className.split(" ")).toContain("truncate");
  });
});

describe("US-QS-30 a select that saves at once", () => {
  afterEach(() => vi.restoreAllMocks());

  const select = (onChange: () => void) => (
    <Select aria-label="Lichtzone" value="1" onChange={onChange} needsNetwork>
      {options}
    </Select>
  );

  it("US-QS-30 · offline it shows the stored value, takes no change and says why next to it", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onChange = vi.fn();
    render(select(onChange));
    const field = screen.getByRole<HTMLSelectElement>("combobox", { name: "Lichtzone" });
    fireEvent.change(field, { target: { value: "2" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(field.value).toBe("1");
    expect(field.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(field.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Du bist offline. Das geht erst wieder mit Verbindung.");
    // The picker does not open: the press is held.
    expect(fireEvent.mouseDown(field)).toBe(false);
    expect(fireEvent.keyDown(field, { key: "ArrowDown" })).toBe(false);
    expect(fireEvent.keyDown(field, { key: "Tab" })).toBe(true);
  });

  it("US-QS-30 · online again it takes a change without a reload", () => {
    const state = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onChange = vi.fn();
    render(select(onChange));
    state.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    const field = screen.getByRole("combobox", { name: "Lichtzone" });
    expect(field.hasAttribute("aria-disabled")).toBe(false);
    expect(fireEvent.mouseDown(field)).toBe(true);
    fireEvent.change(field, { target: { value: "2" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 · US-QS-32 online it keeps the caller's aria-disabled (a select that saves)", () => {
    render(
      <Select aria-label="Lichtzone" value="1" onChange={() => {}} aria-disabled needsNetwork>
        {options}
      </Select>,
    );
    expect(screen.getByRole("combobox", { name: "Lichtzone" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
  });
});
