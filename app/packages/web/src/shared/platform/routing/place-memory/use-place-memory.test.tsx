// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLACE_KEY, forgetPlace, storedPlace } from "./place-store";
import { usePlaceMemory } from "./use-place-memory";

const NOW = 1_800_000_000_000;

function Keeper({ account }: { account: string }) {
  usePlaceMemory(account);
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => void navigate("/collection/plant/p7?sheet=care")}>
        Pflege
      </button>
      <button type="button" onClick={() => void navigate("/collection/gone-page")}>
        Weg
      </button>
    </>
  );
}

const open = (path: string, account = "a1") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Keeper account={account} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("US-QS-32 · SG-SYS-02 the place of the keeper is recorded while they use the app", () => {
  it("US-QS-32 the page the keeper is on is stored under their account", () => {
    open("/discover?view=suggestions");
    expect(storedPlace("a1", NOW)).toBe("/discover?view=suggestions");
  });

  it("US-QS-32 a step to another page stores that page, and an open sheet is left out of the address", () => {
    const { getByRole } = open("/today");
    act(() => getByRole("button", { name: "Pflege" }).click());
    expect(storedPlace("a1", NOW)).toBe("/collection/plant/p7");
  });

  it("US-QS-32 the root address and an address that no route knows are never stored", () => {
    const { getByRole } = open("/");
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
    act(() => getByRole("button", { name: "Weg" }).click());
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
  });

  it("US-QS-32 when the keeper leaves the app the time of the visit moves to that moment", () => {
    open("/friends");
    vi.setSystemTime(NOW + 3 * 60 * 60 * 1000);
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    // 10 h after the start, but 7 h after the keeper left: the place still counts.
    expect(storedPlace("a1", NOW + 10 * 60 * 60 * 1000)).toBe("/friends");
  });

  it("US-QS-32 coming back to the app does not move the time", () => {
    open("/friends");
    vi.setSystemTime(NOW + 3 * 60 * 60 * 1000);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(storedPlace("a1", NOW + 10 * 60 * 60 * 1000)).toBeUndefined();
  });

  it("US-QS-32 a page that unloads moves the time as well", () => {
    open("/friends");
    vi.setSystemTime(NOW + 3 * 60 * 60 * 1000);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(storedPlace("a1", NOW + 10 * 60 * 60 * 1000)).toBe("/friends");
  });

  it("US-QS-32 a place forgotten at sign-out does not come back when the page unloads after it", () => {
    open("/friends");
    forgetPlace();
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
  });

  it("US-QS-32 after a forgotten place the next step stores the page again", () => {
    const { getByRole } = open("/friends");
    forgetPlace();
    act(() => getByRole("button", { name: "Pflege" }).click());
    expect(storedPlace("a1", NOW)).toBe("/collection/plant/p7");
  });

  it("US-QS-32 a page with a search is stored without its search text (q=)", () => {
    open("/discover?view=catalog&q=rosa");
    expect(storedPlace("a1", NOW)).toBe("/discover?view=catalog");
  });

  it("US-QS-32 the search text is left out when the keeper leaves the app as well", () => {
    open("/discover?view=catalog&q=rosa");
    vi.setSystemTime(NOW + 60 * 60 * 1000);
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    expect(storedPlace("a1", NOW + 2 * 60 * 60 * 1000)).toBe("/discover?view=catalog");
  });

  it("US-QS-32 the browse of the Sammlung keeps its filter and sorting and drops only the search text", () => {
    open("/collection?view=species&q=rosa&filter=caught&sort=family");
    expect(storedPlace("a1", NOW)).toBe("/collection?view=species&filter=caught&sort=family");
  });
});
