// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoundCheck } from "./round-check";

afterEach(cleanup);

const classesOf = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(" ");

describe("US-QS-18 the round check completes one task of a row (issue 2434, SG-CTRL-02)", () => {
  it("US-QS-18 it is a native button named by its label, not a checkbox that waits for a save", () => {
    render(<RoundCheck aria-label="Ficus als gegossen eintragen" onClick={vi.fn()} />);
    const check = screen.getByRole("button", { name: "Ficus als gegossen eintragen" });
    expect(check.tagName).toBe("BUTTON");
    expect(check.getAttribute("type")).toBe("button");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(check.hasAttribute("aria-checked")).toBe(false);
    expect(check.hasAttribute("aria-pressed")).toBe(false);
  });

  it("US-QS-18 · SG-TOUCH-01 its hit area is 44 by 44 px, and the drawn circle inside it is smaller and decorative", () => {
    render(<RoundCheck aria-label="Ficus als gegossen eintragen" onClick={vi.fn()} />);
    const check = screen.getByRole("button");
    expect(classesOf(check)).toEqual(expect.arrayContaining(["size-11", "shrink-0"]));
    const circle = check.querySelector("span");
    expect(circle?.getAttribute("aria-hidden")).toBe("true");
    expect(classesOf(circle)).toEqual(expect.arrayContaining(["rounded-full", "border-2"]));
    expect(check.textContent).toBe("");
  });

  it("US-QS-18 a tap, Enter and Space each call onClick once", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<RoundCheck aria-label="Ficus als gegossen eintragen" onClick={onClick} />);
    const check = screen.getByRole("button");
    await user.click(check);
    expect(onClick).toHaveBeenCalledTimes(1);
    check.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(2);
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("US-QS-32 the tapped check shows the spinner in its circle and keeps the focus; another one stays as it is", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    const checks = (writing: boolean) => (
      <>
        <RoundCheck aria-label="Ficus als gegossen eintragen" writing={writing} onClick={onClick} />
        <RoundCheck
          aria-label="Monstera als gegossen eintragen"
          writing={writing}
          onClick={onClick}
        />
      </>
    );
    const { rerender } = render(checks(false));
    const ficus = screen.getByRole("button", { name: "Ficus als gegossen eintragen" });
    const monstera = screen.getByRole("button", { name: "Monstera als gegossen eintragen" });
    await user.click(ficus);
    rerender(checks(true));
    expect(ficus.getAttribute("aria-busy")).toBe("true");
    expect(ficus.getAttribute("aria-disabled")).toBe("true");
    expect(ficus.hasAttribute("disabled")).toBe(false);
    expect(ficus.querySelector(".animate-spin")).not.toBeNull();
    expect(document.activeElement).toBe(ficus);
    expect(monstera.hasAttribute("aria-disabled")).toBe(false);
    expect(monstera.hasAttribute("aria-busy")).toBe(false);
    expect(monstera.querySelector(".animate-spin")).toBeNull();
    await user.click(monstera);
    await user.click(ficus);
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 · DS-37 it shows the focus ring and forwards its ref; caller classes win", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<RoundCheck ref={ref} aria-label="Ficus" className="ml-2" onClick={vi.fn()} />);
    const check = screen.getByRole("button");
    expect(ref.current).toBe(check);
    expect(classesOf(check)).toEqual(
      expect.arrayContaining(["focus-visible:ring-2", "focus-visible:ring-ring", "ml-2"]),
    );
  });

  it("US-QS-18 · SG-COLOR-03 forced colors keep the circle's boundary", () => {
    render(<RoundCheck aria-label="Ficus" onClick={vi.fn()} />);
    const circle = screen.getByRole("button").querySelector("span");
    expect(classesOf(circle)).toContain("forced-colors:border-[ButtonText]");
  });
});
