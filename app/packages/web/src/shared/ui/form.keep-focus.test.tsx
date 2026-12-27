// @vitest-environment jsdom
import { zodResolver } from "@hookform/resolvers/zod";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { Dialog, DialogContent } from "./dialog";
import { Field } from "./field";
import { Form, FormRoot, useFieldForm } from "./form";
import { FormBar } from "./form-bar";
import { Input } from "./input";
import { Sheet, SheetContent } from "./sheet";

beforeAll(() => {
  // jsdom has no matchMedia, Vaul reads it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const MISSING = "Gib einen Namen ein.";
const schema = z.object({ name: z.string().min(1, MISSING), note: z.string() });
type Fields = z.infer<typeof schema>;

function PageForm(props: { onCancel: () => void }) {
  const form = useFieldForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", note: "" },
  });
  return (
    <Form {...form}>
      <FormRoot id="f" onSubmit={form.handleSubmit(() => undefined)} aria-label="Formular">
        <Field control={form.control} name="name" label="Name">
          {(field) => <Input {...field} />}
        </Field>
        <Field control={form.control} name="note" label="Notiz">
          {(field) => <Input {...field} />}
        </Field>
        <FormBar formId="f" onCancel={props.onCancel}>
          Sichern
        </FormBar>
      </FormRoot>
    </Form>
  );
}

const name = () => screen.getByRole("textbox", { name: "Name" });
const button = (label: string) => screen.getByRole("button", { name: label });
/** Whether the browser would move the focus on this press: `fireEvent` returns `false` when it was held. */
const takesFocus = (element: Element) => fireEvent.mouseDown(element);

describe("US-QS-15 a press that leaves or confirms a form keeps the focus in the field, so no new error line moves it", () => {
  it("US-QS-15 · SG-SHEET-04 Abbrechen of a form bar leaves the focus in the empty required field and calls the way out", async () => {
    const onCancel = vi.fn();
    render(<PageForm onCancel={onCancel} />);
    await userEvent.click(name());
    await userEvent.click(button("Abbrechen"));
    expect(document.activeElement).toBe(name());
    expect(screen.queryByText(MISSING)).toBeNull();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("US-QS-15 · US-QS-10 the error still comes when the keeper moves on with Tab or with a press on another field", async () => {
    render(<PageForm onCancel={() => undefined} />);
    await userEvent.click(name());
    await userEvent.tab();
    expect(await screen.findByText(MISSING)).toBeTruthy();
    cleanup();
    render(<PageForm onCancel={() => undefined} />);
    await userEvent.click(name());
    await userEvent.click(screen.getByRole("textbox", { name: "Notiz" }));
    expect(await screen.findByText(MISSING)).toBeTruthy();
  });

  it("US-QS-15 · US-QS-14 the action of a bar without a form holds the press and takes the focus with the click", async () => {
    const onConfirm = vi.fn(() => document.activeElement?.textContent);
    render(
      <>
        <input aria-label="Name" />
        <FormBar onConfirm={onConfirm}>Weiter</FormBar>
      </>,
    );
    await userEvent.click(name());
    expect(takesFocus(button("Weiter"))).toBe(false);
    await userEvent.click(button("Weiter"));
    expect(onConfirm).toHaveLastReturnedWith("Weiter");
  });

  it("US-QS-15 with no field focused the press is left to the browser", () => {
    render(<PageForm onCancel={() => undefined} />);
    expect(takesFocus(button("Abbrechen"))).toBe(true);
    expect(takesFocus(button("Sichern"))).toBe(true);
  });

  it("US-QS-15 · SG-SHEET-02 the close control of a dialog holds the press while a field has the focus", async () => {
    render(
      <Dialog open>
        <DialogContent title="Code" closeLabel="Schließen">
          <input aria-label="Name" />
        </DialogContent>
      </Dialog>,
    );
    await userEvent.click(name());
    expect(takesFocus(button("Schließen"))).toBe(false);
  });

  it("US-QS-15 · SG-SHEET-02 the close control of a bottom sheet holds the press while a field has the focus", async () => {
    render(
      <Sheet open>
        <SheetContent title="Code">
          <input aria-label="Name" />
        </SheetContent>
      </Sheet>,
    );
    await userEvent.click(await screen.findByRole("textbox", { name: "Name" }));
    expect(takesFocus(button("Schließen"))).toBe(false);
  });
});
