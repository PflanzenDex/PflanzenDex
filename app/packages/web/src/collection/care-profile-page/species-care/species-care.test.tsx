// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { effectiveProfile, type CareProfile, type Species } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpeciesCare } from "./species-care";

const species = {
  id: "a1",
  latinName: "Aloe vera",
  standardLevel: 2,
  lightDemandLux: 15_000,
  softLeaf: null,
  dormancyFrom: "11-01",
  dormancyUntil: "03-01",
} as unknown as Species;
const bare = {
  ...species,
  standardLevel: null,
  lightDemandLux: null,
  dormancyFrom: null,
  dormancyUntil: null,
} as Species;
const zones = [
  { id: "z1", name: "Stecklinge", luxCeiling: 5_000, ppfd: null, sortOrder: 1, daylight: false },
  { id: "z2", name: "Fensterbank", luxCeiling: 40_000, ppfd: null, sortOrder: 2, daylight: true },
  { id: "z3", name: "Lampe", luxCeiling: 80_000, ppfd: null, sortOrder: 3, daylight: false },
];
const locations = [{ id: "l1", name: "Südfenster", zoneId: "z2" }];
const catalog = [
  { label: "Schwierigkeit", value: "Leicht" },
  { label: "Substrat", value: null },
];
const token = async () => "tok";

const entryOf = (own: Partial<CareProfile>) => ({
  speciesId: "a1",
  speciesName: "Aloe vera",
  profile: effectiveProfile({
    species,
    profile: own as CareProfile,
    catalogZoneId: "z2",
  }),
});

function server(entries: readonly unknown[], fail = false) {
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/care-profiles")
        return fail ? answer({ error: { code: "internal.error" } }, 500) : answer({ entries });
      if (path === "/light-zones") return answer({ zones });
      if (path === "/locations") return answer({ locations });
      return answer({}, 404);
    }),
  );
}
const show = (of: Species = species, facts: typeof catalog | [] = catalog) =>
  render(
    <SpeciesCare
      api="http://api"
      token={token}
      species={of}
      slot={{
        catalog: facts,
        edit: <button type="button">Pflegeprofil bearbeiten</button>,
        nothing: <p>Für diese Art ist noch keine Pflege bekannt.</p>,
      }}
    />,
  );
/** The text of the row of a label: title, value and source. */
const row = (label: string) => screen.getByText(label).closest("li")?.textContent ?? "";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-09 the care values of the species page (issue 1985, Q-128)", () => {
  it("US-BES-09 without a profile the catalog's values apply, each marked 'Katalog', an unknown one is a row 'unbekannt' (P-08)", async () => {
    server([]);
    show();
    await screen.findByText("Lichtzone");
    expect(row("Lichtzone")).toContain("Fensterbank · Katalog");
    expect(row("Ruhephase")).toContain("1. Nov – 1. März · Katalog");
    expect(row("Schwierigkeit")).toContain("Leicht · Katalog");
    expect(row("Substrat")).toContain("unbekannt");
    expect(row("Substrat")).not.toContain("Katalog");
    expect(screen.queryByText("Soll-Standort Wachstumsphase")).toBeNull();
    expect(screen.getByRole("button", { name: "Pflegeprofil bearbeiten" })).toBeTruthy();
  });

  it("US-BES-09 the keeper's own values apply over the catalog's and say 'Eigene Angabe'", async () => {
    server([entryOf({ lightZoneId: "z3", growthLocationId: "l1", wateringGrowthDays: 7 })]);
    show();
    await screen.findByText("Lichtzone");
    expect(row("Lichtzone")).toContain("Lampe · Eigene Angabe");
    expect(row("Soll-Standort Wachstumsphase")).toContain("Südfenster · Eigene Angabe");
    expect(row("Gießintervall Wachstumsphase")).toContain("7 Tage · Eigene Angabe");
    expect(row("Gießintervall Ruhephase")).toContain("unbekannt");
    expect(row("Soll-Standort Ruhephase")).toContain("Katalog gilt");
  });

  it("US-BES-09 while nothing is known one line stands for the values, with the action (P-09)", async () => {
    server([]);
    show(bare, []);
    expect(await screen.findByText("Für diese Art ist noch keine Pflege bekannt.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByRole("button", { name: "Pflegeprofil bearbeiten" })).toBeTruthy();
  });

  it("US-BES-09 a profile that cannot be read says so with its retry and keeps the action (P-10)", async () => {
    server([], true);
    show();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflegeprofil bearbeiten" })).toBeTruthy();
  });
});
