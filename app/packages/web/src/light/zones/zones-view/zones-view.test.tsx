// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isPlain, isTinted } from "@/shared/ui/button.roles";
import { ZoneForm, type ZoneInput } from "./zones-view";

afterEach(cleanup);

describe("US-LIC-05 zone form (US-QS-32 · F-0186)", () => {
  it("US-QS-32 · F-0186 after an empty send, typing 'Probe Zone' and '300' clears both frames with their labels and messages, and the save follows", async () => {
    const onSave = vi.fn<(input: ZoneInput) => Promise<null>>(async () => null);
    render(<ZoneForm onSave={onSave} />);
    await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    const lux = screen.getByRole("spinbutton", { name: "Lux-Obergrenze" });
    await waitFor(() => expect(name.getAttribute("aria-invalid")).toBe("true"));
    expect(lux.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByRole("alert")).toHaveLength(2);

    await userEvent.type(name, "Probe Zone");
    await userEvent.type(lux, "300");

    await waitFor(() => expect(lux.getAttribute("aria-invalid")).toBeNull());
    expect(name.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryAllByRole("alert")).toEqual([]);
    const labels = [...document.querySelectorAll("label")].filter((l) =>
      ["Name", "Lux-Obergrenze"].includes(l.textContent ?? ""),
    );
    expect(labels.map((l) => l.className.includes("text-destructive"))).toEqual([false, false]);

    await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toEqual({
      name: "Probe Zone",
      luxCeiling: 300,
      ppfd: null,
      sortOrder: null,
    });
  });
});

const zone = { id: "z1", name: "Zone 2", luxCeiling: 15000, ppfd: 300, sortOrder: 2 };

describe("US-QS-32 · issue 2454 the cancel of the zone form (SG-BTN-06)", () => {
  it("US-QS-32 · issue 2454 'Abbrechen' of the new zone form is plain, not tinted", () => {
    render(<ZoneForm onSave={vi.fn(async () => null)} onCancel={vi.fn()} />);
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(isPlain(cancel)).toBe(true);
    expect(isTinted(cancel)).toBe(false);
  });

  it("US-QS-32 · issue 2454 'Abbrechen' of the edit zone form is plain, not tinted, and still closes the form", async () => {
    const onCancel = vi.fn();
    render(<ZoneForm start={zone} onSave={vi.fn(async () => null)} onCancel={onCancel} />);
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(isPlain(cancel)).toBe(true);
    expect(isTinted(cancel)).toBe(false);
    await userEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("US-LIC-05 · issue 1955 the zone form", () => {
  it("US-LIC-05 · issue 1955 the new zone form asks for name and lux ceiling; PPFD waits behind 'Mehr Angaben' with a line that says what it is, and there is no 'Reihenfolge'", () => {
    render(<ZoneForm onSave={vi.fn(async () => null)} />);
    expect(screen.getByRole("textbox", { name: "Name" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Lux-Obergrenze" })).toBeTruthy();
    expect(screen.queryByText("Reihenfolge")).toBeNull();
    const more = screen.getByText("Mehr Angaben").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(within(more).getByText(/PPFD ist die Lichtstärke/)).toBeTruthy();
    expect(within(more).getByText(/Du kannst sie leer lassen/)).toBeTruthy();
  });

  it("US-LIC-05 · issue 1955 a zone with a PPFD opens the group, so nothing is hidden (P-10)", () => {
    render(<ZoneForm start={zone} onSave={vi.fn(async () => null)} />);
    const more = screen.getByText("Mehr Angaben").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(true);
    expect((screen.getByRole("spinbutton", { name: /PPFD/ }) as HTMLInputElement).value).toBe(
      "300",
    );
  });

  it("US-LIC-05 · F-0187 · Q-123 the form never sends an order: the operation places the zone by its lux ceiling", async () => {
    const onSave = vi.fn<(input: ZoneInput) => Promise<null>>(async () => null);
    render(<ZoneForm start={zone} onSave={onSave} />);
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toEqual({
      name: "Zone 2",
      luxCeiling: 15000,
      ppfd: 300,
      sortOrder: null,
    });
  });

  it("US-LIC-05 · Q-124 a lux ceiling above the limit names the limit with a thousands separator", async () => {
    render(<ZoneForm onSave={vi.fn(async () => null)} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Zu hell");
    await userEvent.type(screen.getByRole("spinbutton", { name: "Lux-Obergrenze" }), "300000");
    await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
    expect(await screen.findByText("Gib eine ganze Zahl zwischen 1 und 200.000 ein.")).toBeTruthy();
  });
});
