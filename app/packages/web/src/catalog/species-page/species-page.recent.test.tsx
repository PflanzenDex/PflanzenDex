// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { Species } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountIdProvider } from "@/shared/data";
import {
  readRecentSearches,
  writeRecentSearches,
} from "@/shared/platform/browser/recent-searches/recent-searches";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { SpeciesPage } from "./species-page";

const species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  germanName: "Bogenhanf",
  synonyms: [],
  growthMeasure: "height",
  reviewStatus: "reviewed",
  createdBy: "user",
  own: false,
  version: 1,
} as unknown as Species;

/** The catalog with one hit; the query of each search is kept. */
function fakeServer() {
  const query: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      if (u.pathname === "/species") {
        query.push(u.searchParams.get("q") ?? "");
        return new Response(JSON.stringify({ species: [{ ...species, hit: null }] }));
      }
      return new Response(JSON.stringify(species));
    }),
  );
  return { query };
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/discover?view=catalog"]}>
      <AccountIdProvider account="acc-1">
        <SpeciesPage api="http://api" token={async () => "tok"} openId={null} onChoose={vi.fn()} />
      </AccountIdProvider>
    </MemoryRouter>,
  );

const field = () => screen.getByLabelText<HTMLInputElement>("Lateinischer oder deutscher Name");
const recent = () => screen.queryByRole("heading", { name: "Zuletzt gesucht" });
const hit = () => screen.findByRole("button", { name: /Dracaena trifasciata/ });

beforeEach(() => setViewportWidth(360));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("US-ENT-13 the recent searches of the catalog page", () => {
  it("US-ENT-13 the empty field shows the list above the hits; text in the field hides it", async () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    fakeServer();
    open();
    await hit();
    expect(recent()).toBeTruthy();
    await userEvent.type(field(), "Bo");
    expect(recent()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Suche leeren" }));
    expect(recent()).toBeTruthy();
  });

  it("US-ENT-13 opening a hit of a typed query saves the query", async () => {
    fakeServer();
    open();
    await userEvent.type(await screen.findByLabelText("Lateinischer oder deutscher Name"), "Bogen");
    await userEvent.click(await hit());
    expect(readRecentSearches("acc-1")).toEqual(["Bogen"]);
  });

  it("US-ENT-13 opening a species with an empty field saves nothing", async () => {
    fakeServer();
    open();
    await userEvent.click(await hit());
    expect(readRecentSearches("acc-1")).toEqual([]);
  });

  it("US-ENT-13 a tap on an entry fills the field and searches for it", async () => {
    writeRecentSearches("acc-1", ["Aloe"]);
    const { query } = fakeServer();
    open();
    const list = (await screen.findByRole("heading", { name: "Zuletzt gesucht" })).closest(
      "section",
    ) as HTMLElement;
    await userEvent.click(within(list).getByRole("button", { name: "Aloe" }));
    expect(field().value).toBe("Aloe");
    expect(recent()).toBeNull();
    await vi.waitFor(() => expect(query).toContain("Aloe"), { timeout: 2000 });
  });
});
