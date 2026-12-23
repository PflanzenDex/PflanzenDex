// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountIdProvider } from "@/shared/data";
import { tabAccount } from "@/shared/data/api";
import { errorText } from "@/shared/lib/error-text";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import {
  readRecentSearches,
  writeRecentSearches,
} from "@/shared/platform/browser/recent-searches/recent-searches";
import { RecentSearches, useRememberSearch } from "./recent-searches";

/** A search as a host builds it: the field, the list under it and a button that stands for "a hit is opened". */
function Search() {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const remember = useRememberSearch();
  return (
    <>
      <input
        ref={field}
        aria-label="Suche"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="button" onClick={() => remember(text)}>
        Treffer öffnen
      </button>
      <RecentSearches shown={text.trim() === ""} level={2} onPick={setText} field={field} />
    </>
  );
}

const host = (account: string) => (
  <StrictMode>
    <AccountIdProvider account={account}>
      <AnnouncerProvider>
        <Search />
      </AnnouncerProvider>
    </AccountIdProvider>
  </StrictMode>
);

const saved = (...queries: string[]) => {
  writeRecentSearches("acc-1", queries);
  return render(host("acc-1"));
};

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Suche" });
const list = () => screen.queryByRole("list");
const lines = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const announced = () =>
  document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";
const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.removeAttribute("data-input");
  window.localStorage.clear();
  tabAccount.sub = undefined;
});

describe("US-ENT-13 the recent searches under the empty search field", () => {
  it("US-ENT-13 without a saved query there is no list, no title and no empty state", () => {
    render(host("acc-1"));
    expect(list()).toBeNull();
    expect(screen.queryByText("Zuletzt gesucht")).toBeNull();
    expect(screen.queryByRole("button", { name: "Alle löschen" })).toBeNull();
  });

  it('US-ENT-13 lists the queries newest first under "Zuletzt gesucht", each with its own remove button', () => {
    saved("Hoya", "Aloe");
    expect(screen.getByRole("heading", { name: "Zuletzt gesucht", level: 2 })).toBeTruthy();
    expect(lines()).toEqual(["Hoya", "Aloe"]);
    expect(screen.getByRole("button", { name: "Suche „Hoya“ löschen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Suche „Aloe“ löschen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Alle löschen" })).toBeTruthy();
  });

  it("US-ENT-13 is hidden while the field holds text and back when it is empty", () => {
    saved("Aloe");
    fireEvent.change(field(), { target: { value: "Ho" } });
    expect(screen.queryByText("Zuletzt gesucht")).toBeNull();
    fireEvent.change(field(), { target: { value: "" } });
    expect(screen.getByText("Zuletzt gesucht")).toBeTruthy();
  });

  it("US-ENT-13 a query without an opened hit is not saved; opening a hit saves it", () => {
    render(host("acc-1"));
    fireEvent.change(field(), { target: { value: "Aloe" } });
    fireEvent.change(field(), { target: { value: "" } });
    expect(list()).toBeNull();
    fireEvent.change(field(), { target: { value: "Aloe" } });
    press("Treffer öffnen");
    fireEvent.change(field(), { target: { value: "" } });
    expect(lines()).toEqual(["Aloe"]);
  });

  it("US-ENT-13 two accounts on one device do not see each other's searches (P-04)", () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    render(host("acc-2"));
    expect(list()).toBeNull();
  });

  it("US-ENT-13 outside an account nothing is kept and nothing is shown", () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    render(<Search />);
    fireEvent.change(field(), { target: { value: "Hoya" } });
    press("Treffer öffnen");
    fireEvent.change(field(), { target: { value: "" } });
    expect(list()).toBeNull();
    expect(readRecentSearches("acc-1")).toEqual(["Aloe"]);
  });

  it("US-ENT-13 a tap on an entry puts the query into the field and keeps the order", () => {
    saved("Hoya", "Aloe");
    press("Aloe");
    expect(field().value).toBe("Aloe");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya", "Aloe"]);
    expect(document.activeElement).toBe(document.body);
  });

  it("US-ENT-13 after a keyboard pick the focus goes on in the field", () => {
    saved("Aloe");
    document.documentElement.setAttribute("data-input", "keyboard");
    press("Aloe");
    expect(document.activeElement).toBe(field());
  });
});

describe("US-ENT-13 · SG-FEED-03 removing with its undo", () => {
  it('US-ENT-13 a removed query leaves "<result> · Rückgängig" in its place, said once', () => {
    saved("Hoya", "Aloe", "Ficus");
    press("Suche „Aloe“ löschen");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya", "Ficus"]);
    expect(lines()).toEqual(["Hoya", "„Aloe“ gelöscht · Rückgängig", "Ficus"]);
    expect(announced()).toBe("„Aloe“ gelöscht");
  });

  it("US-ENT-13 undo puts the query back at its place; the focus goes back to its remove button", () => {
    saved("Hoya", "Aloe", "Ficus");
    screen.getByRole("button", { name: "Suche „Aloe“ löschen" }).focus();
    press("Suche „Aloe“ löschen");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rückgängig: „Aloe“" }));
    press("Rückgängig: „Aloe“");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya", "Aloe", "Ficus"]);
    expect(lines()).toEqual(["Hoya", "Aloe", "Ficus"]);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Suche „Aloe“ löschen" }),
    );
    expect(announced()).toBe("Rückgängig gemacht.");
  });

  it.each([
    ["Rückgängig: „Aloe“", "Suche „Aloe“ löschen"],
    ["Rückgängig: alle Suchen", "Alle löschen"],
  ])("US-ENT-13 %s after a sign-out elsewhere writes nothing and says why", (undo, remove) => {
    tabAccount.sub = "sub-1";
    saved("Aloe");
    press(remove);
    press(undo);
    expect(readRecentSearches("acc-1")).toEqual([]);
    expect(announced()).toBe(errorText("access.not_signed_in"));
    expect(screen.getByRole("button", { name: undo })).toBeTruthy();
  });

  it("US-ENT-13 two removals are taken back in either order", () => {
    saved("a", "b", "c", "d");
    press("Suche „b“ löschen");
    press("Suche „c“ löschen");
    press("Rückgängig: „b“");
    press("Rückgängig: „c“");
    expect(readRecentSearches("acc-1")).toEqual(["a", "b", "c", "d"]);
  });

  it("US-ENT-13 after 8 s the undo is gone and so is the query; the focus moves to the next row", async () => {
    saved("Hoya", "Aloe", "Ficus");
    press("Suche „Aloe“ löschen");
    await later(7999);
    expect(screen.getByRole("button", { name: "Rückgängig: „Aloe“" })).toBeTruthy();
    await later(1);
    expect(lines()).toEqual(["Hoya", "Ficus"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ficus" }));
  });

  it("US-ENT-13 the last removed query still offers its undo, then the list is gone", async () => {
    saved("Aloe");
    document.documentElement.setAttribute("data-input", "keyboard");
    press("Suche „Aloe“ löschen");
    expect(screen.getByText("Zuletzt gesucht")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Alle löschen" })).toBeNull();
    await later(8000);
    expect(screen.queryByText("Zuletzt gesucht")).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it("US-ENT-13 after a tap the field does not take the focus when the list goes", async () => {
    saved("Aloe");
    press("Suche „Aloe“ löschen");
    await later(8000);
    expect(document.activeElement).toBe(document.body);
  });

  it('US-ENT-13 "Alle löschen" removes all; undo brings them back in their order', () => {
    saved("Hoya", "Aloe", "Ficus");
    press("Alle löschen");
    expect(readRecentSearches("acc-1")).toEqual([]);
    expect(lines()).toEqual(["Alle gelöscht · Rückgängig"]);
    expect(announced()).toBe("Alle gelöscht");
    press("Rückgängig: alle Suchen");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya", "Aloe", "Ficus"]);
    expect(lines()).toEqual(["Hoya", "Aloe", "Ficus"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Alle löschen" }));
  });

  it('US-ENT-13 a query removed before "Alle löschen" keeps its own undo after "Alle" is taken back', () => {
    saved("Hoya", "Aloe", "Ficus");
    press("Suche „Aloe“ löschen");
    press("Alle löschen");
    expect(lines()).toEqual(["Alle gelöscht · Rückgängig"]);
    press("Rückgängig: alle Suchen");
    expect(lines()).toEqual(["Hoya", "„Aloe“ gelöscht · Rückgängig", "Ficus"]);
    press("Rückgängig: „Aloe“");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya", "Aloe", "Ficus"]);
  });

  it('US-ENT-13 a second "Alle löschen" within the window takes back the queries of both', () => {
    saved("Hoya", "Aloe");
    press("Alle löschen");
    fireEvent.change(field(), { target: { value: "Ficus" } });
    press("Treffer öffnen");
    fireEvent.change(field(), { target: { value: "" } });
    press("Alle löschen");
    expect(readRecentSearches("acc-1")).toEqual([]);
    press("Rückgängig: alle Suchen");
    expect(readRecentSearches("acc-1")).toEqual(["Ficus", "Hoya", "Aloe"]);
  });

  it("US-ENT-13 a running undo survives typing in the field", () => {
    saved("Hoya", "Aloe");
    press("Suche „Aloe“ löschen");
    fireEvent.change(field(), { target: { value: "x" } });
    fireEvent.change(field(), { target: { value: "" } });
    press("Rückgängig: „Aloe“");
    expect(lines()).toEqual(["Hoya", "Aloe"]);
  });
});
