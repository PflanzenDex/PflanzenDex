// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installResizeObserver } from "@/shared/testing/resize-observer-mock";
import { isPlain, isTinted } from "@/shared/ui/button.roles";
import { ZoneForm, type ZoneInput } from "./zones-view";

// The daylight switch sits in the form: a Radix switch in a `<form>` measures its hidden input (US-LIC-06).
installResizeObserver();
afterEach(cleanup);

describe("US-LIC-05 zone form (US-QS-32 · F-0186)", () => {
  it("US-QS-32 · F-0186 after an empty send, typing 'Probe Zone' and '300' clears both frames with their labels and messages, and the save follows", async () => {
    const onSave = vi.fn<(input: ZoneInput) => Promise<null>>(async () => null);
    render(<ZoneForm onSave={onSave} />);
    await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    const lux = screen.getByRole("textbox", { name: "Lux-Obergrenze" });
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
      daylight: false,
    });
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
    expect(screen.getByRole("textbox", { name: "Lux-Obergrenze" })).toBeTruthy();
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
    expect((screen.getByRole("textbox", { name: /PPFD/ }) as HTMLInputElement).value).toBe("300");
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
      daylight: false,
    });
  });

  it("US-LIC-05 · Q-124 a lux ceiling above the limit names the limit with a thousands separator", async () => {
    render(<ZoneForm onSave={vi.fn(async () => null)} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Zu hell");
    await userEvent.type(screen.getByRole("textbox", { name: "Lux-Obergrenze" }), "300000");
    await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
    expect(await screen.findByText("Gib eine ganze Zahl zwischen 1 und 200.000 ein.")).toBeTruthy();
  });

  it("US-LIC-05 · Q-124 · issue 1961 the lux field shows the stored ceiling grouped, drops the points once it is edited and groups again when left", async () => {
    const onSave = vi.fn<(input: ZoneInput) => Promise<null>>(async () => null);
    render(<ZoneForm start={zone} onSave={onSave} />);
    const lux = screen.getByRole<HTMLInputElement>("textbox", { name: "Lux-Obergrenze" });
    expect(lux.value).toBe("15.000");
    await userEvent.click(lux);
    expect(lux.value).toBe("15.000");
    await userEvent.type(lux, "{Backspace}", { initialSelectionStart: 6 });
    expect(lux.value).toBe("1500");
    await userEvent.clear(lux);
    await userEvent.type(lux, "110000");
    await userEvent.tab();
    expect(lux.value).toBe("110.000");
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ luxCeiling: 110000 });
  });

  it.each([
    ["1.500", 1500],
    ["1500", 1500],
  ])("US-LIC-05 · Q-124 · issue 1961 a lux ceiling typed as %j is %j", async (typed, sent) => {
    const onSave = vi.fn<(input: ZoneInput) => Promise<null>>(async () => null);
    render(<ZoneForm onSave={onSave} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Fenster");
    await userEvent.type(screen.getByRole("textbox", { name: "Lux-Obergrenze" }), typed);
    await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ luxCeiling: sent });
  });

  it.each(["1,5", "1.5", "15.00"])(
    "US-LIC-05 · Q-124 · issue 1961 a lux ceiling typed as %j is refused, not read as another number",
    async (typed) => {
      const onSave = vi.fn(async () => null);
      render(<ZoneForm onSave={onSave} />);
      await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Fenster");
      await userEvent.type(screen.getByRole("textbox", { name: "Lux-Obergrenze" }), typed);
      await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
      expect(
        await screen.findByText("Gib eine ganze Zahl zwischen 1 und 200.000 ein."),
      ).toBeTruthy();
      expect(onSave).not.toHaveBeenCalled();
    },
  );
});

describe("US-LIC-06 · Q-103 the daylight switch of the zone form", () => {
  it("US-LIC-06 the form has a switch 'Tageslicht reicht' with the line 'Diese Zone braucht keine Lampe.', off for a new zone", () => {
    render(<ZoneForm onSave={vi.fn(async () => null)} />);
    const sw = screen.getByRole("switch", { name: "Tageslicht reicht" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Diese Zone braucht keine Lampe.")).toBeTruthy();
    expect(sw.getAttribute("aria-describedby")).toBe(
      screen.getByText("Diese Zone braucht keine Lampe.").id,
    );
  });

  it("US-LIC-06 · SG-SHAPE-07 · issue 3272 no box pulls the daylight row outwards, so it lines up with the fields", () => {
    render(<ZoneForm start={zone} onSave={vi.fn(async () => null)} />);
    const sw = screen.getByRole("switch", { name: "Tageslicht reicht" });
    const pulled: string[] = [];
    for (let box = sw.parentElement; box && box.tagName !== "FORM"; box = box.parentElement) {
      pulled.push(...box.className.split(/\s+/).filter((c) => /^-m[xlrse]?-/.test(c)));
    }
    expect(pulled).toEqual([]);
  });

  it("US-LIC-06 the switch shows the stored mark of a zone", () => {
    render(<ZoneForm start={{ ...zone, daylight: true }} onSave={vi.fn(async () => null)} />);
    expect(
      screen.getByRole("switch", { name: "Tageslicht reicht" }).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("US-LIC-06 the switch applies with 'Sichern', not at once: the mark goes out with the save", async () => {
    const onSave = vi.fn<(input: ZoneInput) => Promise<null>>(async () => null);
    render(<ZoneForm start={zone} onSave={onSave} />);
    await userEvent.click(screen.getByRole("switch", { name: "Tageslicht reicht" }));
    expect(
      screen.getByRole("switch", { name: "Tageslicht reicht" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toEqual({
      name: "Zone 2",
      luxCeiling: 15000,
      ppfd: 300,
      sortOrder: null,
      daylight: true,
    });
  });

  it("US-LIC-06 the keeper reaches and turns the switch with the keyboard", async () => {
    const onSave = vi.fn<(input: ZoneInput) => Promise<null>>(async () => null);
    render(<ZoneForm onSave={onSave} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Fenster");
    await userEvent.type(screen.getByRole("textbox", { name: "Lux-Obergrenze" }), "8000");
    await userEvent.tab();
    const sw = screen.getByRole("switch", { name: "Tageslicht reicht" });
    expect(document.activeElement).toBe(sw);
    await userEvent.keyboard(" ");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Lichtzone anlegen" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({ name: "Fenster", daylight: true });
  });
});
