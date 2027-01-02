// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmAlert } from "./confirm-alert";

afterEach(cleanup);

function renderAlert(props: { destructive?: boolean } = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <ConfirmAlert
      open
      title="3 Pflanzen mit Freunden teilen?"
      text="Freunde sehen: Art, Name."
      confirmLabel="3 Pflanzen teilen"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    />,
  );
  return { onConfirm, onCancel };
}

const verbs = () => screen.getAllByRole("button").filter((b) => b.textContent?.trim() !== "");

describe("US-QS-32 · SG-SHEET-05 the alert before a step", () => {
  it("US-QS-32 · SG-SHEET-05 the title asks the question and one line says what follows", () => {
    renderAlert();
    const dialog = screen.getByRole("dialog", { name: "3 Pflanzen mit Freunden teilen?" });
    expect(dialog.textContent).toContain("Freunde sehen: Art, Name.");
  });

  it("US-QS-32 · SG-SHEET-05 two verb buttons, never Ja or Nein, and Abbrechen comes first and takes the focus", async () => {
    renderAlert();
    expect(verbs().map((b) => b.textContent)).toEqual(["Abbrechen", "3 Pflanzen teilen"]);
    await waitFor(() => expect(document.activeElement).toBe(verbs()[0]));
  });

  it("US-QS-32 · SG-SHEET-05 the verb confirms and Abbrechen and Escape cancel", async () => {
    const { onConfirm, onCancel } = renderAlert();
    await userEvent.click(screen.getByRole("button", { name: "3 Pflanzen teilen" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 · SG-BTN-02 one filled button: the verb for a wanted step, Abbrechen for a step that ends something", () => {
    const { unmount } = render(
      <ConfirmAlert
        open
        title="t"
        text="x"
        confirmLabel="Verb"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const filled = () =>
      verbs()
        .filter((b) => b.className.split(/\s+/).includes("bg-primary"))
        .map((b) => b.textContent);
    expect(filled()).toEqual(["Verb"]);
    unmount();
    render(
      <ConfirmAlert
        open
        destructive
        title="t"
        text="x"
        confirmLabel="Verb"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(filled()).toEqual(["Abbrechen"]);
    expect(screen.getByRole("button", { name: "Verb" }).className.split(/\s+/)).toContain(
      "text-destructive",
    );
  });

  it("US-QS-32 · P-10 a refusal stays in the alert as an alert text, and a running step waits", () => {
    const onConfirm = vi.fn();
    const alert = (busy: boolean) => (
      <ConfirmAlert
        open
        busy={busy}
        title="t"
        text="x"
        confirmLabel="Verb"
        error="Das ging nicht."
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />
    );
    const view = render(alert(false));
    expect(screen.getByRole("alert").textContent).toBe("Das ging nicht.");
    const verb = screen.getByRole("button", { name: "Verb" }) as HTMLButtonElement;
    fireEvent.click(verb);
    view.rerender(alert(true));
    expect(verb.getAttribute("aria-disabled")).toBe("true");
    expect(verb.getAttribute("aria-busy")).toBe("true");
    expect(verb.disabled).toBe(false);
    fireEvent.click(verb);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 · SG-STATE-03 a refusal is the shared error form with its own mark, not a hand-made red box", () => {
    render(
      <ConfirmAlert
        open
        title="t"
        text="x"
        confirmLabel="Verb"
        error="Das ging nicht."
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const mark = screen.getByRole("alert").querySelector("svg.lucide-octagon-alert");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
  });
});
