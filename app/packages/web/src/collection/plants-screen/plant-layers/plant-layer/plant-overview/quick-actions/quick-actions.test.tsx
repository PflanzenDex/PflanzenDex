// @vitest-environment jsdom
import { useContext } from "react";
import { createPortal } from "react-dom";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/shared/ui/button";
import { ResultHost } from "../../plant-layer.slot";
import { MeasureButton, QuickActions } from "./quick-actions";

const CARD = { id: "e1", name: "Birkenfeige" } as SpecimenCard;

afterEach(cleanup);

/** The slot "Gießen" of the monitoring module: a tinted button, and its refusal drawn into the host under the row (issue 2536). */
function Water() {
  const host = useContext(ResultHost);
  return (
    <>
      <Button type="button" variant="tinted">
        Gießen
      </Button>
      {host ? createPortal(<p>Abgelehnt</p>, host) : null}
    </>
  );
}

const row = () => screen.getByRole("group", { name: "Schnellaktionen" });
const classes = (el: Element) => el.className.split(/\s+/);

describe("US-QS-23 · SG-BTN-01 · SG-BTN-02 the quick actions of a plant: Messen filled, Gießen and Foto tinted (owner decision 2026-11-22, issue 2424)", () => {
  it("US-QS-23 · issue 2424 the row holds Messen, Gießen and Foto in this order, one named group", () => {
    render(<QuickActions card={CARD} onMeasure={vi.fn()} onPhoto={vi.fn()} water={<Water />} />);
    expect(
      within(row())
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Messen", "Gießen", "Foto"]);
  });

  it("US-QS-23 · SG-BTN-02 only Messen is filled; Gießen and Foto are tinted, so the layer shows one filled button", () => {
    render(<QuickActions card={CARD} onMeasure={vi.fn()} onPhoto={vi.fn()} water={<Water />} />);
    expect(classes(screen.getByRole("button", { name: "Messen: Birkenfeige" }))).toContain(
      "bg-primary",
    );
    for (const name of ["Gießen", "Foto: Birkenfeige"]) {
      const classNames = classes(screen.getByRole("button", { name }));
      expect(classNames, name).toContain("bg-accent");
      expect(classNames, name).not.toContain("bg-primary");
    }
    expect(
      screen.getAllByRole("button").filter((button) => classes(button).includes("bg-primary")),
    ).toHaveLength(1);
  });

  it("NFR-13 · SG-TOUCH-01 the row wraps and the buttons share it, so at 200 % text a button moves to the next row and keeps 44 px", () => {
    render(<QuickActions card={CARD} onMeasure={vi.fn()} onPhoto={vi.fn()} water={<Water />} />);
    expect(classes(row().firstElementChild as Element)).toEqual(
      expect.arrayContaining(["flex", "flex-wrap"]),
    );
    expect(classes(row())).toEqual(
      expect.arrayContaining(["[&>div>button]:grow", "[&>div>button]:basis-1/4"]),
    );
    for (const button of within(row()).getAllByRole("button")) {
      expect(classes(button), button.textContent ?? "").toContain("min-h-[44px]");
    }
  });

  it("US-QS-23 Messen and Foto name their plant, and Messen and Foto call their own handler", async () => {
    const onMeasure = vi.fn();
    const onPhoto = vi.fn();
    render(<QuickActions card={CARD} onMeasure={onMeasure} onPhoto={onPhoto} />);
    await userEvent.click(screen.getByRole("button", { name: "Foto: Birkenfeige" }));
    expect(onPhoto).toHaveBeenCalledOnce();
    expect(onMeasure).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Messen: Birkenfeige" }));
    expect(onMeasure).toHaveBeenCalledOnce();
  });

  it("US-QS-23 a layer that cannot measure has no Messen and no Foto, and keeps Gießen", () => {
    render(<QuickActions card={CARD} water={<Water />} />);
    expect(screen.queryByRole("button", { name: /^Messen/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Foto/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Gießen" })).toBeTruthy();
  });

  it("US-QS-15 · issue 2536 what Gießen says beyond its label is drawn into the box directly below the row, not into the row", () => {
    render(<QuickActions card={CARD} onMeasure={vi.fn()} water={<Water />} />);
    const result = screen.getByText("Abgelehnt");
    const host = result.parentElement as HTMLElement;
    expect(row().nextElementSibling).toBe(host);
    expect(row().contains(host)).toBe(false);
    expect(row().querySelector("p")).toBeNull();
    expect(host.textContent).toBe("Abgelehnt");
  });

  it("US-QS-32 · SG-SHAPE-09 · DS-54 no line is reserved under the row: the empty box takes no height, with and without a slot (owner decision 2026-12-22)", () => {
    for (const water of [<Button type="button">Gießen</Button>, undefined]) {
      const { container, unmount } = render(
        <QuickActions card={CARD} onMeasure={vi.fn()} water={water} />,
      );
      const host = row().nextElementSibling as HTMLElement;
      expect(host.tagName).toBe("DIV");
      expect(host.childNodes).toHaveLength(0);
      // The empty box is not drawn, so it takes no height and no distance: nothing stands between the row and what follows.
      expect(host.getAttribute("class")).toBe("empty:hidden");
      expect(container.firstElementChild?.children).toHaveLength(2);
      unmount();
    }
  });

  it("US-QS-32 · SG-SHAPE-09 · US-QS-15 the block sets no distance around itself: the 24 px to what follows are the page's", () => {
    const { container } = render(<QuickActions card={CARD} onMeasure={vi.fn()} />);
    const block = container.firstElementChild as HTMLElement;
    expect(classes(block).filter((name) => /^-?[mp][trblxy]?-/.test(name))).toEqual([]);
  });

  it("US-QS-15 · SG-SHAPE-07 a refusal stands 8 px under the row, from the column of the block", () => {
    const { container } = render(
      <QuickActions card={CARD} onMeasure={vi.fn()} water={<Water />} />,
    );
    expect(classes(container.firstElementChild as HTMLElement)).toEqual(
      expect.arrayContaining(["flex", "flex-col", "gap-2"]),
    );
  });

  it("US-QS-32 · SG-TOUCH-01 'Gießen' keeps the same width while its label changes: the buttons keep 8 px of side padding, so three equal shares hold the longer word", () => {
    render(<QuickActions card={CARD} onMeasure={vi.fn()} onPhoto={vi.fn()} water={<Water />} />);
    expect(classes(row())).toContain("[&>div>button]:px-2");
  });

  it("US-QS-15 · issue 2536 the box is no live region: the shared live region says the result, the line only shows it", () => {
    render(<QuickActions card={CARD} onMeasure={vi.fn()} water={<Water />} />);
    const host = screen.getByText("Abgelehnt").parentElement as HTMLElement;
    expect(host.closest("[aria-live], [role=status], [role=alert]")).toBeNull();
  });

  it("US-QS-23 the measure button names its plant", () => {
    render(<MeasureButton card={CARD} onMeasure={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Messen: Birkenfeige" }).textContent).toBe("Messen");
  });
});
