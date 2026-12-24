// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { healthText } from "./health-text";

afterEach(() => vi.useRealTimers());

const treated = (doneAt: string) =>
  healthText({ treatmentOpen: false, lastTreated: { reason: "Thripse", doneAt } });

describe("US-QS-32 · SG-FMT-01 · US-SOZ-08 'Zuletzt behandelt' reads like every summary date (#2151)", () => {
  it("US-QS-32 within 7 days the day is relative", () => {
    vi.useFakeTimers({ now: new Date("2026-11-04T10:00:00") });
    expect(plain(treated("2026-11-02"))).toBe("Zuletzt behandelt: Thripse, vor 2 Tagen");
    expect(plain(treated("2026-11-03"))).toBe("Zuletzt behandelt: Thripse, gestern");
  });

  it("US-QS-32 an older day stays TT.MM.JJJJ", () => {
    vi.useFakeTimers({ now: new Date("2026-11-04T10:00:00") });
    expect(plain(treated("2026-09-10"))).toBe("Zuletzt behandelt: Thripse, 10.09.2026");
  });
});
