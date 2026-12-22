// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LampLight } from "@pflanzendex/core";
import { LampLightBody, LampValues, type LampLightActions } from "./lamp-light";
import { setProfileTimeZone } from "@/shared/data";
import { plain } from "@/shared/testing/plain-text";

const NOW = "2026-10-20T12:00:00Z";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));
  setProfileTimeZone("Europe/Berlin");
});
afterEach(() => {
  cleanup();
  setProfileTimeZone(null);
  vi.useRealTimers();
});

const measured = (id: string, measuredOn: string): LampLight["measurements"][number] => ({
  id,
  equipmentId: "l1",
  measuredOn,
  lux: 6500,
  distanceCm: null,
  method: null,
});

const lamp = (measurements: LampLight["measurements"]): LampLight => ({
  id: "l1",
  name: "Growbox",
  status: "active",
  zone: null,
  powerW: null,
  manufacturerLux: null,
  last: measurements[0] ?? null,
  measurements,
  effective: null,
  check: null,
});

const actions: LampLightActions = {
  busy: false,
  onMeasure: async () => true,
  onData: () => {},
  onLimit: () => {},
};

const value = (on: string): string => {
  render(<LampValues lamp={lamp([measured("m1", on)])} zoned={false} />);
  const text = plain(screen.getByText("Gemessen").nextElementSibling?.textContent ?? null);
  cleanup();
  return text;
};

describe("US-EQU-03 · SG-FMT-01 the dates of a lamp's measurements read as the keeper's dates, not as ISO dates (issue 3132)", () => {
  it("US-EQU-03 the last measurement shows its date as 'am TT.MM.JJJJ'", () => {
    expect(value("2026-10-01")).toBe("6.500 lx am 01.10.2026");
  });

  it("US-EQU-03 the last measurement of up to 7 days ago reads relative, seen from the keeper's today", () => {
    expect(value("2026-10-20")).toBe("6.500 lx heute");
    expect(value("2026-10-19")).toBe("6.500 lx gestern");
    expect(value("2026-10-17")).toBe("6.500 lx vor 3 Tagen");
  });

  it("US-EQU-03 'today' is the day in the time zone of the profile, not the UTC day", () => {
    // 2026-10-20T12:00:00Z is already 2026-10-21 in Kiritimati (UTC+14).
    setProfileTimeZone("Pacific/Kiritimati");
    expect(value("2026-10-20")).toBe("6.500 lx gestern");
  });

  it("US-EQU-03 every entry of 'Alle Messungen' is a history entry and shows 'TT.MM.JJJJ', a recent one too", () => {
    render(
      <LampLightBody
        lamp={lamp([measured("m2", "2026-10-19"), measured("m1", "2026-10-01")])}
        actions={actions}
      />,
    );
    const history = screen.getByText("Alle Messungen (2)").closest("details") as HTMLElement;
    const entries = within(history)
      .getAllByRole("listitem", { hidden: true })
      .map((entry) => plain(entry.textContent));
    expect(entries).toEqual(["19.10.2026: 6.500 lx", "01.10.2026: 6.500 lx"]);
  });
});
