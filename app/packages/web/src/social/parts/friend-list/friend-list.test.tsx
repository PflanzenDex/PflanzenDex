import { afterEach, describe, expect, it } from "vitest";
import { setProfileTimeZone } from "../../../shared/data";
import { sinceText } from "./friend-list";

afterEach(() => setProfileTimeZone(null));

describe("US-QS-32 F-0254 how long two keepers are friends reads as German, never as a raw date within a week", () => {
  const now = new Date("2026-12-14T12:00:00.000Z");

  it("US-QS-32 F-0254 today, yesterday and a few days read 'seit heute', 'seit gestern' and 'seit 3 Tagen'", () => {
    setProfileTimeZone("Europe/Berlin");
    expect(sinceText("2026-12-14T08:00:00.000Z", now)).toBe("seit heute");
    expect(sinceText("2026-12-13T08:00:00.000Z", now)).toBe("seit gestern");
    expect(sinceText("2026-12-11T08:00:00.000Z", now)).toBe("seit 3 Tagen");
  });

  it("US-QS-32 F-0254 beyond a week it is the date, in the day of the keeper's own zone", () => {
    setProfileTimeZone("Europe/Berlin");
    expect(sinceText("2026-10-06T12:00:00.000Z", now)).toBe("seit 06.10.2026");
    // 23:30 UTC on the 5th is already the 6th in Berlin: the keeper's day counts, not the UTC day (NFR-08).
    expect(sinceText("2026-10-05T23:30:00.000Z", now)).toBe("seit 06.10.2026");
  });
});
