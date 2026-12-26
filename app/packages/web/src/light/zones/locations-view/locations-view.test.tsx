// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isPlain, isTinted } from "@/shared/ui/button.roles";
import { LocationForm } from "./locations-view";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("US-LIC-05 location form (US-QS-32 · F-0186)", () => {
  it("US-QS-32 · F-0186 after an empty send, typing 'Probe Standort' clears the frame, the label and the message together", async () => {
    const onSave = vi.fn(async () => null);
    render(<LocationForm zones={[]} onSave={onSave} />);
    await userEvent.click(screen.getByRole("button", { name: "Standort anlegen" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    await waitFor(() => expect(name.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    await userEvent.type(name, "Probe Standort");

    await waitFor(() => expect(name.getAttribute("aria-invalid")).toBeNull());
    expect(screen.queryAllByRole("alert")).toEqual([]);
    const label = [...document.querySelectorAll("label")].find((l) => l.textContent === "Name");
    expect(label?.className.includes("text-destructive")).toBe(false);
  });
});

const zone = {
  id: "z1",
  name: "Zone 2",
  luxCeiling: 15000,
  ppfd: 300,
  sortOrder: 2,
  daylight: false,
};
/** The four standard zones as an account has them: the first is the cutting light, 2 to 4 are for adult plants. */
const zones = [
  { id: "a", name: "Zone 1", luxCeiling: 3000, ppfd: 60, sortOrder: 1, daylight: false },
  { id: "b", name: "Zone 2", luxCeiling: 15000, ppfd: 300, sortOrder: 2, daylight: false },
  { id: "c", name: "Zone 3", luxCeiling: 30000, ppfd: 600, sortOrder: 3, daylight: false },
  { id: "d", name: "Zone 4", luxCeiling: 60000, ppfd: 1200, sortOrder: 4, daylight: false },
];

describe("US-LIC-05 · issue 1953 the light zone of a location", () => {
  it("US-LIC-05 · issue 1953 'Keine Lichtzone' is the last choice and the line under the field appears only while it is chosen", async () => {
    render(<LocationForm zones={[zone]} onSave={vi.fn(async () => null)} />);
    const select = screen.getByRole("combobox", { name: "Lichtzone" });
    const options = within(select).getAllByRole("option");
    expect(options.at(-1)?.textContent).toBe("Keine Lichtzone");
    // One zone only: the cutting light is the first zone, so nothing is chosen for an adult plant yet.
    expect((select as HTMLSelectElement).value).toBe("");
    const hint = screen.getByText("Ohne Lichtzone fehlen die Hinweise zum Licht.");
    expect((select.getAttribute("aria-describedby") ?? "").split(" ")).toContain(hint.id);
    await userEvent.selectOptions(select, "z1");
    expect(screen.queryByText("Ohne Lichtzone fehlen die Hinweise zum Licht.")).toBeNull();
  });

  it("US-LIC-05 · issue 1953 a new location starts in the first zone for adult plants, the second of the account", () => {
    render(<LocationForm zones={zones} onSave={vi.fn(async () => null)} />);
    const select = screen.getByRole("combobox", { name: "Lichtzone" }) as HTMLSelectElement;
    expect(select.value).toBe("b");
    expect(screen.queryByText("Ohne Lichtzone fehlen die Hinweise zum Licht.")).toBeNull();
  });

  it("US-LIC-05 · issue 1917 the zone a location was saved with is the start of the next new location", async () => {
    const onSave = vi.fn(async () => null);
    render(<LocationForm zones={zones} onSave={onSave} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Balkon");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Lichtzone" }), "c");
    await userEvent.click(screen.getByRole("button", { name: "Standort anlegen" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    cleanup();
    render(<LocationForm zones={zones} onSave={onSave} />);
    expect((screen.getByRole("combobox", { name: "Lichtzone" }) as HTMLSelectElement).value).toBe(
      "c",
    );
  });

  it("US-LIC-05 · issue 1917 a refused save keeps the start, and a zone that is gone or 'Keine Lichtzone' is never preselected", async () => {
    const onSave = vi.fn(async () => ({
      code: "location.in_use",
      text: "Hier stehen noch Pflanzen.",
    }));
    render(<LocationForm zones={zones} onSave={onSave} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Balkon");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Lichtzone" }), "d");
    await userEvent.click(screen.getByRole("button", { name: "Standort anlegen" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    cleanup();
    render(<LocationForm zones={zones} onSave={vi.fn(async () => null)} />);
    expect((screen.getByRole("combobox", { name: "Lichtzone" }) as HTMLSelectElement).value).toBe(
      "b",
    );
    cleanup();
    localStorage.setItem("pflanzendex.location.zone", "gone");
    render(<LocationForm zones={zones} onSave={vi.fn(async () => null)} />);
    expect((screen.getByRole("combobox", { name: "Lichtzone" }) as HTMLSelectElement).value).toBe(
      "b",
    );
  });

  it("US-LIC-05 · issue 1953 a location that has no zone keeps none when it is changed", () => {
    const start = { id: "l1", name: "Fensterbank", lightZoneId: null, kind: "indoor" as const };
    render(<LocationForm zones={zones} start={start} onSave={vi.fn(async () => null)} />);
    expect((screen.getByRole("combobox", { name: "Lichtzone" }) as HTMLSelectElement).value).toBe(
      "",
    );
    expect(screen.getByText("Ohne Lichtzone fehlen die Hinweise zum Licht.")).toBeTruthy();
  });

  it("US-LIC-05 · Q-121 'Innen oder außen' is a segmented control with 'Innen' first and chosen, and it saves the other choice", async () => {
    const onSave = vi.fn(async () => null);
    render(<LocationForm zones={zones} onSave={onSave} />);
    const group = screen.getByRole("group", { name: "Innen oder außen" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Innen", "Außen"]);
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("combobox", { name: "Innen oder außen" })).toBeNull();
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Terrasse");
    await userEvent.click(within(group).getByRole("button", { name: "Außen" }));
    expect(within(group).getByRole("button", { name: "Außen" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Standort anlegen" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect((onSave.mock.calls as unknown[][])[0]?.[0]).toEqual({
      name: "Terrasse",
      lightZoneId: "b",
      kind: "outdoor",
    });
  });
});

describe("US-QS-32 · issue 2454 the cancel of the location form (SG-BTN-06)", () => {
  it("US-QS-32 · issue 2454 'Abbrechen' of the new location form is plain, not tinted", () => {
    render(<LocationForm zones={[]} onSave={vi.fn(async () => null)} onCancel={vi.fn()} />);
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(isPlain(cancel)).toBe(true);
    expect(isTinted(cancel)).toBe(false);
  });

  it("US-QS-32 · issue 2454 'Abbrechen' of the edit location form is plain, not tinted, and still closes the form", async () => {
    const onCancel = vi.fn();
    const start = { id: "l1", name: "Fensterbank", lightZoneId: "z1", kind: "indoor" as const };
    render(
      <LocationForm
        zones={[zone]}
        start={start}
        onSave={vi.fn(async () => null)}
        onCancel={onCancel}
      />,
    );
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(isPlain(cancel)).toBe(true);
    expect(isTinted(cancel)).toBe(false);
    await userEvent.click(cancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
