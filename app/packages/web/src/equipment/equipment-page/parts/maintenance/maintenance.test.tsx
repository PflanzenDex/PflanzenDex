// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EquipmentRow } from "../../../equipment-api";
import { Maintenance } from "./maintenance";

const device = (extra: Partial<EquipmentRow> = {}): EquipmentRow => ({
  id: "d1",
  type: "Timer",
  name: "Timer A",
  status: "active",
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  lightZoneId: null,
  powerW: null,
  luxStatement: null,
  inOperationSince: null,
  checkIntervalDays: null,
  lastCheckedOn: null,
  lifetimeValue: null,
  lifetimeSource: null,
  supply: null,
  agentLink: null,
  assignedSpecimenId: null,
  assignedLocationId: null,
  diameterCm: null,
  heightCm: null,
  material: null,
  drainage: null,
  ...extra,
});

const actions = () => ({ busy: false, onSave: vi.fn(), onChecked: vi.fn() });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Freezes the clock (Date only) at the given instant, so "Zuletzt geprüft" is relative to a known day (US-QS-32). */
const clockAt = (iso: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
};

/** The text a screen reader adds to the field: the elements its `aria-describedby` names. */
const describedBy = (field: HTMLElement) =>
  (field.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

/** The value (dd) that follows a label (dt) in the operation list. */
const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe("US-EQU-04 operation and maintenance of a device", () => {
  it("US-EQU-04 shows missing values as unknown and no interval as not set (P-08)", () => {
    const { container } = render(<Maintenance item={device()} actions={actions()} />);
    const text = container.textContent ?? "";
    expect(text).toContain("keins gesetzt");
    expect(text).toContain("noch nie");
    expect(text.match(/unbekannt/g)).toHaveLength(2);
  });

  it("US-EQU-04 shows the lifetime only as the manufacturer's statement with its source", () => {
    const item = device({ lifetimeValue: "50.000 Stunden", lifetimeSource: "Datenblatt" });
    const { container } = render(<Maintenance item={item} actions={actions()} />);
    expect(container.textContent).toContain(
      "50.000 Stunden (Herstellerangabe, Quelle: Datenblatt)",
    );
  });

  it("US-EQU-04 a consumable shows nothing of it", () => {
    const { container } = render(
      <Maintenance item={device({ type: "Substrate", status: null })} actions={actions()} />,
    );
    expect(container.textContent).toBe("");
  });

  it("US-EQU-04 'Prüfung eintragen' sends today's date", async () => {
    const a = actions();
    render(<Maintenance item={device()} actions={a} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Prüfung eintragen: Timer A" }));
    expect(a.onChecked).toHaveBeenCalledWith(
      expect.objectContaining({ id: "d1" }),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
  });

  it("US-EQU-04 saves the interval and since-date; empty fields are sent as unknown", async () => {
    const a = actions();
    render(<Maintenance item={device()} actions={a} />);
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: "Prüfintervall (optional)" }), "90");
    await user.click(screen.getByRole("button", { name: "Betriebsdaten sichern" }));
    expect(a.onSave).toHaveBeenCalledWith(expect.objectContaining({ id: "d1" }), {
      inOperationSince: null,
      checkIntervalDays: 90,
      lifetimeValue: null,
      lifetimeSource: null,
    });
  });

  it("US-EQU-04 refuses a lifetime without a source and a bad interval before sending", async () => {
    const a = actions();
    render(<Maintenance item={device()} actions={a} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Lebensdauer laut Hersteller (optional)"), "10 Jahre");
    await user.click(screen.getByRole("button", { name: "Betriebsdaten sichern" }));
    expect(await screen.findByText(/braucht ihre Quelle/)).toBeTruthy();
    const source = screen.getByRole("textbox", { name: "Quelle der Lebensdauer" });
    expect(source.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(source)).toContain("braucht ihre Quelle");
    expect(document.activeElement).toBe(source);
    await user.type(source, "Datenblatt");
    await user.type(screen.getByRole("textbox", { name: "Prüfintervall (optional)" }), "0");
    await user.click(screen.getByRole("button", { name: "Betriebsdaten sichern" }));
    expect(await screen.findByText(/von 1 bis 3650 Tagen/)).toBeTruthy();
    const interval = screen.getByRole("textbox", { name: "Prüfintervall (optional)" });
    expect(interval.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(interval)).toContain("von 1 bis 3650 Tagen");
    expect(document.activeElement).toBe(interval);
    expect(a.onSave).not.toHaveBeenCalled();
  });

  it("US-EQU-04 · US-QS-32 · issue 1961 the source field shows once a lifetime is typed, without 'optional'", async () => {
    render(<Maintenance item={device()} actions={actions()} />);
    const user = userEvent.setup();
    expect(screen.queryByRole("textbox", { name: /Quelle der Lebensdauer/ })).toBeNull();
    await user.type(screen.getByLabelText("Lebensdauer laut Hersteller (optional)"), "10 Jahre");
    expect(screen.getByRole("textbox", { name: "Quelle der Lebensdauer" })).toBeTruthy();
  });

  it("US-EQU-04 · issue 1961 a typed source stays visible when its lifetime is emptied (P-10)", async () => {
    const item = device({ lifetimeValue: "10 Jahre", lifetimeSource: "Datenblatt" });
    render(<Maintenance item={item} actions={actions()} />);
    await userEvent.setup().clear(screen.getByLabelText("Lebensdauer laut Hersteller (optional)"));
    expect(screen.getByDisplayValue("Datenblatt")).toBeTruthy();
  });

  it.each(["Lamp", "Timer", "Sensor", "Ventilation", "Pump"] as const)(
    "US-EQU-04 · US-QS-32 · issue 1961 the part shows for the running kind %s (Q-104)",
    (type) => {
      render(<Maintenance item={device({ type })} actions={actions()} />);
      expect(screen.getByText("Betrieb und Wartung")).toBeTruthy();
    },
  );

  it.each(["Pot", "Other"] as const)(
    "US-EQU-04 · US-QS-32 · issue 1961 the part does not show for %s (Q-104)",
    (type) => {
      const { container } = render(<Maintenance item={device({ type })} actions={actions()} />);
      expect(container.textContent).toBe("");
    },
  );

  it("US-EQU-04 · issue 1961 a pot that already holds an entry keeps the part, so nothing disappears (P-10)", () => {
    const item = device({ type: "Pot", checkIntervalDays: 90 });
    render(<Maintenance item={item} actions={actions()} />);
    expect(screen.getByRole("button", { name: "Prüfung eintragen: Timer A" })).toBeTruthy();
  });
});

describe("US-QS-32 dates of a device in its operation list", () => {
  it("US-QS-32 'In Betrieb seit' shows the absolute date TT.MM.JJJJ, not the stored form", () => {
    clockAt("2026-11-15T12:00:00Z");
    render(<Maintenance item={device({ inOperationSince: "2026-09-13" })} actions={actions()} />);
    expect(valueOf("In Betrieb seit")).toBe("13.09.2026");
  });

  it("US-QS-32 'Zuletzt geprüft' reads 'heute' on the day it was checked", () => {
    clockAt("2026-11-15T12:00:00Z");
    render(<Maintenance item={device({ lastCheckedOn: "2026-11-15" })} actions={actions()} />);
    expect(valueOf("Zuletzt geprüft")).toBe("heute");
  });

  it("US-QS-32 'Zuletzt geprüft' reads 'vor 3 Tagen' within 7 days", () => {
    clockAt("2026-11-15T12:00:00Z");
    render(<Maintenance item={device({ lastCheckedOn: "2026-11-12" })} actions={actions()} />);
    expect(valueOf("Zuletzt geprüft")).toBe("vor 3\u00a0Tagen");
  });

  it("US-QS-32 'Zuletzt geprüft' from 8 days back shows TT.MM.JJJJ and 'noch nie' stays", () => {
    clockAt("2026-11-15T12:00:00Z");
    const { unmount } = render(
      <Maintenance item={device({ lastCheckedOn: "2026-11-07" })} actions={actions()} />,
    );
    expect(valueOf("Zuletzt geprüft")).toBe("07.11.2026");
    unmount();
    render(<Maintenance item={device()} actions={actions()} />);
    expect(valueOf("Zuletzt geprüft")).toBe("noch nie");
  });

  it("US-QS-32 after 'Prüfung eintragen' the line reads 'heute'", async () => {
    clockAt("2026-11-15T12:00:00Z");
    const a = actions();
    const { rerender } = render(<Maintenance item={device()} actions={a} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Prüfung eintragen: Timer A" }));
    expect(a.onChecked).toHaveBeenCalledWith(expect.objectContaining({ id: "d1" }), "2026-11-15");
    rerender(<Maintenance item={device({ lastCheckedOn: "2026-11-15" })} actions={a} />);
    expect(valueOf("Zuletzt geprüft")).toBe("heute");
  });
});

describe("US-QS-15 SG-SHAPE-07 the maintenance disclosure (issue 3073)", () => {
  const classesOf = (el: Element | null | undefined) => el?.className.split(" ") ?? [];

  it("US-QS-15 · US-QS-32 its row takes no margin; the fields are 12 px apart, one column at phone width (issue 1961)", () => {
    render(<Maintenance item={device()} actions={actions()} />);
    const details = screen.getByText("Betrieb und Wartung").closest("details");
    expect(classesOf(details).filter((c) => /m[tby]-/.test(c))).toEqual([]);
    const content = details?.querySelector("summary")?.nextElementSibling;
    expect(classesOf(content)).toContain("gap-3");
    expect(classesOf(content).filter((c) => /^-?m[ty]-/.test(c))).toEqual([]);
    const form = details?.querySelector("form");
    expect(classesOf(form).filter((c) => /^-?m[ty]-/.test(c))).toEqual([]);
    const column = form?.firstElementChild;
    expect(classesOf(column)).toContain("gap-3");
    const fields = column?.firstElementChild?.firstElementChild;
    expect(classesOf(fields)).toEqual(expect.arrayContaining(["grid-cols-1", "gap-3"]));
    expect(classesOf(fields)).not.toContain("grid-cols-2");
  });
});
