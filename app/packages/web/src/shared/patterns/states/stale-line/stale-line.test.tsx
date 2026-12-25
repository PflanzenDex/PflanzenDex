// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setProfileTimeZone } from "@/shared/data/time-zone";
import { useStaleCopy } from "@/shared/request/stale-copy";
import { StaleScope } from "./stale-line";

function Copy({ at }: { at: string | undefined }) {
  useStaleCopy(at === undefined ? undefined : Date.parse(at));
  return <p>page</p>;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T18:00:00Z"));
  setProfileTimeZone("Europe/Berlin");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setProfileTimeZone(null);
});

describe("US-QS-30 the day of a stored copy", () => {
  it("US-QS-30 names the day and time of the oldest copy on screen, once", () => {
    render(
      <StaleScope>
        <Copy at="2026-12-25T13:03:00Z" />
        <Copy at="2026-12-24T07:30:00Z" />
      </StaleScope>,
    );
    expect(screen.getAllByText(/^Stand:/)).toHaveLength(1);
    expect(screen.getByText("Stand: gestern, 08:30 Uhr")).toBeTruthy();
  });

  it("US-QS-30 says nothing while no copy is shown, and takes the line away with the copy", () => {
    const view = render(
      <StaleScope>
        <Copy at={undefined} />
      </StaleScope>,
    );
    expect(screen.queryByText(/^Stand:/)).toBeNull();
    view.rerender(
      <StaleScope>
        <Copy at="2026-12-25T13:03:00Z" />
      </StaleScope>,
    );
    expect(screen.getByText("Stand: heute, 14:03 Uhr")).toBeTruthy();
    view.rerender(
      <StaleScope>
        <Copy at={undefined} />
      </StaleScope>,
    );
    expect(screen.queryByText(/^Stand:/)).toBeNull();
  });
});
