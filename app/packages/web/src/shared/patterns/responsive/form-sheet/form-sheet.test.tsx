// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCoarsePointer, setViewportWidth } from "@/shared/testing/viewport-mock";
import { layout, setWindowHeight, stubSheetLayout } from "@/shared/ui/sheet.test-helpers";
import { FormBar } from "@/shared/ui/form-bar";
import { FormSheet } from "./form-sheet";

// US-QS-32, SG-SHEET-02, SG-SHEET-09: a form of a task on an object is a modal sheet at full height, a dialog from md.
afterEach(() => {
  cleanup();
  setCoarsePointer(false);
  vi.restoreAllMocks();
});

function Form(props: { onSubmit?: () => void }) {
  return (
    <form
      id="task-form"
      aria-label="Messung erfassen"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit?.();
      }}
    >
      <label>
        Wert
        <input defaultValue="12" />
      </label>
      <FormBar formId="task-form">Sichern</FormBar>
    </form>
  );
}

describe("US-QS-32 · SG-SHEET-09 a form sheet below md opens at full height with its actions in the top bar", () => {
  beforeEach(() => {
    layout.content = 1200;
    stubSheetLayout();
    setWindowHeight(800);
    setViewportWidth(360);
  });

  it("US-QS-32 · SG-SHEET-02 it opens at full height, however short its content is, and keeps both heights", async () => {
    layout.content = 100;
    render(
      <FormSheet title="Messen" onClose={() => undefined}>
        <Form />
      </FormSheet>,
    );
    const sheet = await screen.findByRole("dialog", { name: "Messen" });
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("two"));
    expect(sheet.style.getPropertyValue("--sheet-height")).toBe("800px");
    expect(within(sheet).getByRole("separator", { name: "Höhe ändern" })).toBeTruthy();
  });

  it("US-QS-32 · SG-SHEET-04 Abbrechen, Escape and the confirming action sit where the top bar puts them, and a close goes to the owner of the form", async () => {
    const onClose = vi.fn();
    render(
      <FormSheet title="Messen" onClose={onClose}>
        <Form />
      </FormSheet>,
    );
    const sheet = await screen.findByRole("dialog", { name: "Messen" });
    const cancel = await within(sheet).findByRole("button", { name: "Abbrechen" });
    expect(cancel.closest("[data-top-bar-leading]")).not.toBeNull();
    expect(
      within(sheet).getByRole("button", { name: "Sichern" }).closest("[data-top-bar-trailing]"),
    ).not.toBeNull();
    await userEvent.click(cancel);
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("US-QS-32 · SG-SHEET-03 a hidden form sheet leaves the page and keeps what was typed when it shows again", async () => {
    function Toggle() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <button onClick={() => setHidden((h) => !h)}>Schicht wechseln</button>
          <FormSheet title="Messen" onClose={() => undefined} hidden={hidden}>
            <label>
              Wert
              <input />
            </label>
          </FormSheet>
        </>
      );
    }
    render(<Toggle />);
    await userEvent.type(await screen.findByLabelText("Wert"), "44");
    // The modal hides the page behind it from the pointer, so the toggle is pressed as a click.
    fireEvent.click(screen.getByText("Schicht wechseln"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Messen" })).toBeNull());
    fireEvent.click(screen.getByText("Schicht wechseln"));
    expect(((await screen.findByLabelText("Wert")) as HTMLInputElement).value).toBe("44");
  });
});

describe("US-QS-32 · SG-SHEET-04 from md the form sheet is a dialog with the same top bar", () => {
  it("US-QS-32 a dialog named after the task, Abbrechen leading, the action trailing", async () => {
    setViewportWidth(1024);
    render(
      <FormSheet title="Messen" onClose={() => undefined}>
        <Form />
      </FormSheet>,
    );
    const dialog = await screen.findByRole("dialog", { name: "Messen" });
    const cancel = await within(dialog).findByRole("button", { name: "Abbrechen" });
    expect(cancel.closest("[data-top-bar]")).toBe(
      within(dialog).getByRole("button", { name: "Sichern" }).closest("[data-top-bar]"),
    );
    expect(dialog.getAttribute("data-sheet-height")).toBeNull();
  });
});

describe("US-QS-32 · SG-SHEET-07 a form that edits stored values opens on its title on a touch device", () => {
  it.each([360, 1024])(
    "US-QS-32 at %i px the title takes the focus, no text is selected",
    async (width) => {
      setCoarsePointer(true);
      setViewportWidth(width);
      render(
        <FormSheet title="Kennzeichen ändern" onClose={() => undefined} editsStored>
          <label>
            Kennzeichen
            <input defaultValue="rot" />
          </label>
        </FormSheet>,
      );
      const title = await screen.findByRole("heading", { name: "Kennzeichen ändern" });
      await waitFor(() => expect(document.activeElement).toBe(title));
    },
  );

  it("US-QS-32 a form for typing something new opens on its first field, also on a touch device", async () => {
    setCoarsePointer(true);
    setViewportWidth(1024);
    render(
      <FormSheet title="Messen" onClose={() => undefined}>
        <label>
          Wert
          <input />
        </label>
      </FormSheet>,
    );
    const field = await screen.findByLabelText("Wert");
    await waitFor(() => expect(document.activeElement).toBe(field));
  });
});
