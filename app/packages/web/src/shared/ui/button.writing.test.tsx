// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./button.with-write";

afterEach(cleanup);

/** What a keeper sees and a screen reader hears of a button that writes, as one value. */
const lookOf = (el: HTMLElement) => ({
  disabled: (el as HTMLButtonElement).disabled,
  ariaDisabled: el.getAttribute("aria-disabled") === "true",
  busy: el.getAttribute("aria-busy") === "true",
  spinner: el.querySelector(".animate-spin") !== null,
});
const PENDING = { disabled: false, ariaDisabled: true, busy: true, spinner: true };
const AT_REST = { disabled: false, ariaDisabled: false, busy: false, spinner: false };

/** Two rows that share one running flag, as the rows of a list with one write hook do. */
function Rows(props: { onWrite: () => void }) {
  const [writing, setWriting] = useState(false);
  const row = (name: string) => (
    <Button
      writing={writing}
      onClick={() => {
        props.onWrite();
        setWriting(true);
      }}
    >
      {name}
    </Button>
  );
  return (
    <>
      {row("Nord")}
      {row("Ost")}
    </>
  );
}

describe("US-QS-32 one pending look after a tap, and the focus stays on the control (SG-BTN-04)", () => {
  it("US-QS-32 the tapped control shows the spinner beside its unchanged label and keeps the focus", async () => {
    render(<Rows onWrite={vi.fn()} />);
    const nord = screen.getByRole("button", { name: "Nord" });
    await userEvent.click(nord);
    expect(lookOf(nord)).toEqual(PENDING);
    expect(nord.textContent).toBe("Sichert …Nord");
    expect(document.activeElement).toBe(nord);
  });

  it("US-QS-32 a control that was not tapped keeps its look, and no further press writes", async () => {
    const onWrite = vi.fn();
    const user = userEvent.setup();
    render(<Rows onWrite={onWrite} />);
    const nord = screen.getByRole("button", { name: "Nord" });
    const ost = screen.getByRole("button", { name: "Ost" });
    await user.click(nord);
    expect(lookOf(ost)).toEqual(AT_REST);
    await user.click(ost);
    await user.click(nord);
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onWrite).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 after the write the control is at rest with the focus; a later write it did not start is not its own", async () => {
    const button = (writing: boolean) => (
      <Button writing={writing} onClick={vi.fn()}>
        Sichern
      </Button>
    );
    const { rerender } = render(button(false));
    const save = screen.getByRole("button", { name: "Sichern" });
    await userEvent.click(save);
    rerender(button(true));
    expect(lookOf(save)).toEqual(PENDING);
    rerender(button(false));
    expect(lookOf(save)).toEqual(AT_REST);
    expect(document.activeElement).toBe(save);
    rerender(button(true));
    expect(lookOf(save)).toEqual(AT_REST);
  });

  it("US-QS-32 Enter in a field of the form shows the pending look on the submit button", async () => {
    function Form() {
      const [writing, setWriting] = useState(false);
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setWriting(true);
          }}
        >
          <input aria-label="Name" />
          <Button type="submit" writing={writing}>
            Sichern
          </Button>
        </form>
      );
    }
    render(<Form />);
    await userEvent.type(screen.getByRole("textbox"), "a{Enter}");
    expect(lookOf(screen.getByRole("button"))).toEqual(PENDING);
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("US-QS-32 a control that goes away after its write leaves the focus on what took its place, not on the body", async () => {
    const list = (names: string[]) => (
      <main>
        <ul>
          {names.map((name) => (
            <li key={name}>
              <Button writing={false}>{name}</Button>
            </li>
          ))}
        </ul>
      </main>
    );
    const { rerender } = render(list(["Nord", "Ost"]));
    await userEvent.click(screen.getByRole("button", { name: "Nord" }));
    rerender(list(["Ost"]));
    await Promise.resolve();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ost" }));
  });

  it("US-QS-32 the spinner takes the place of the icon, so a button of only an icon shows it too", () => {
    render(
      <Button size="icon" aria-label="Löschen" pending>
        <svg />
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Löschen" });
    expect(lookOf(button)).toEqual(PENDING);
    expect(button.className).toContain("[&>svg]:hidden");
  });
});
