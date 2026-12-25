// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { CareProfileEntry, SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../../../../shared/data";
import { profileFacts } from "./profile-facts";
import { ProfileSection } from "./profile-section";

const card = { id: "e1", name: "Aloe", speciesId: "a1" } as SpecimenCard;
const ACCESS = { api: "http://api", token: async () => "tok" };

type Profile = CareProfileEntry["profile"];
type Layered<T> = {
  catalog: T | null;
  own: T | null;
  effective: T | null;
  source: Profile["lightZone"]["source"];
};
const layer = <T,>(catalog: T | null, own: T | null): Layered<T> => ({
  catalog,
  own,
  effective: own ?? catalog,
  source: own !== null ? "profile" : catalog !== null ? "catalog" : "unknown",
});

const entry = (profile: Partial<CareProfileEntry["profile"]> = {}): CareProfileEntry =>
  ({
    speciesId: "a1",
    speciesName: "Aloe vera",
    activeSpecimens: 1,
    wateringHint: null,
    lightNeedUnknown: false,
    deviates: false,
    mergedInto: null,
    notice: null,
    profile: {
      growthLocation: layer<string>(null, null),
      dormancyLocation: layer<string>(null, null),
      lightZone: layer<string>(null, null),
      dormancy: layer({ from: "11-01", until: "02-28" }, null),
      wateringGrowthDays: layer<number>(null, null),
      wateringDormancyDays: layer<number>(null, null),
      ownHints: layer<string>(null, null),
      ...profile,
    },
  }) as unknown as CareProfileEntry;

function show(entries: CareProfileEntry[], failing = false) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (failing && path === "/care-profiles")
        return Response.json({ error: { code: "system.unexpected", text: "x" } }, { status: 500 });
      if (path === "/care-profiles") return Response.json({ entries });
      if (path === "/locations")
        return Response.json({
          locations: [{ id: "s1", name: "Fensterbank", lightZoneId: null, kind: "room" }],
        });
      return Response.json({}, { status: 404 });
    }),
  );
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <ProfileSection card={card} access={ACCESS} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The facts as the keeper reads them: the title, the value and the source of each row. */
const rows = () =>
  screen.getAllByRole("listitem").map((li) => li.textContent?.replaceAll("\u00A0", " "));

describe("US-QS-32 · #1968 Q-128 the values of the care profile that apply stand as fact rows above 'Pflegeprofil bearbeiten'", () => {
  it("US-QS-32 · Q-128 every value reads with its source: 'Katalog' for the catalog, 'Eigene Angabe' for the keeper's own", async () => {
    show([
      entry({
        growthLocation: layer<string>(null, "s1"),
        dormancy: layer({ from: "11-01", until: "02-28" }, null),
        wateringGrowthDays: layer<number>(null, 12),
      }),
    ]);
    await screen.findByText("Fensterbank");
    expect(rows()).toEqual([
      "Soll-Standort Wachstumsphase Fensterbank · Eigene Angabe",
      "Soll-Standort Ruhephase Katalog gilt · Katalog",
      "Ruhephase 1. Nov – 28. Feb · Katalog",
      "Gießintervall Wachstumsphase 12 Tage · Eigene Angabe",
      "Gießintervall Ruhephase unbekannt",
    ]);
  });

  it("US-QS-32 · Q-128 · P-08 a value nobody knows reads 'unbekannt' and names no source", async () => {
    show([entry({ dormancy: layer(null, null) })]);
    await screen.findAllByText("Katalog gilt");
    const dormancy = screen.getByText("Ruhephase", { selector: "span" }).closest("li");
    expect(dormancy?.textContent?.replaceAll("\u00A0", " ")).toBe("Ruhephase unbekannt");
  });

  it("US-QS-32 · #1968 · SG-TYPE-05 M1 the label stands above its value in every row, so the value never takes the room of the label at 200 % text", async () => {
    show([entry({ growthLocation: layer<string>(null, "s1") })]);
    await screen.findByText("Fensterbank");
    const row = screen.getByText("Soll-Standort Wachstumsphase").closest("li") as HTMLElement;
    const [title, meta] = Array.from(row.querySelectorAll("span")).filter((e) =>
      ["Soll-Standort Wachstumsphase", "Fensterbank · Eigene Angabe"].includes(
        (e.textContent ?? "").replaceAll("\u00a0", " "),
      ),
    );
    expect(title).toBeTruthy();
    // The value is no trailing cell of the row (it would squeeze the title); it is the first line of the meta text.
    expect(row.querySelector(".tabular-nums")).toBeNull();
    expect(meta?.querySelector(".text-base")?.textContent).toBe("Fensterbank");
  });

  it("US-QS-32 · P-08 a target of the keeper's own whose location is not in the list is not told as the catalog: it reads 'Eigene Angabe' and names no source", async () => {
    show([entry({ growthLocation: layer<string>(null, "gone") })]);
    await screen.findAllByText("Katalog gilt");
    const row = screen.getByText("Soll-Standort Wachstumsphase").closest("li") as HTMLElement;
    expect(row.textContent?.replaceAll("\u00a0", " ")).toBe(
      "Soll-Standort Wachstumsphase Eigene Angabe",
    );
    expect(row.textContent).not.toContain("Katalog");
  });

  it("US-QS-32 · P-08 · P-10 a species without an entry says 'Pflegeprofil: unbekannt', not nothing, and keeps the action", async () => {
    show([{ ...entry(), speciesId: "other" } as CareProfileEntry]);
    expect(await screen.findByText("Pflegeprofil: unbekannt")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflegeprofil bearbeiten" })).toBeTruthy();
  });

  it("US-QS-32 · Q-128 a watering interval of one day reads 'Tag', not 'Tage'", async () => {
    show([entry({ wateringDormancyDays: layer<number>(null, 1) })]);
    expect(await screen.findByText("1 Tag")).toBeTruthy();
  });

  it("US-QS-32 · Q-128 the facts stand above the action that changes them, under the visible label 'Pflegeprofil'", async () => {
    show([entry()]);
    await screen.findAllByText("Katalog gilt");
    const heading = screen.getByRole("heading", { level: 2, name: "Pflegeprofil" });
    const facts = screen.getAllByRole("listitem")[0] as HTMLElement;
    const action = screen.getByRole("button", { name: "Pflegeprofil bearbeiten" });
    const follows = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(heading, facts)).toBe(true);
    expect(follows(facts, action)).toBe(true);
    expect(heading.className).not.toContain("sr-only");
  });

  it("US-QS-32 · #1968 a fact row is plain content: it opens nothing and carries no chevron (SG-TOUCH-02)", async () => {
    show([entry()]);
    await screen.findAllByText("Katalog gilt");
    const list = screen.getAllByRole("listitem")[0]?.closest("ul") as HTMLElement;
    expect(within(list).queryAllByRole("link")).toEqual([]);
    expect(within(list).queryAllByRole("button")).toEqual([]);
    expect(list.querySelector("svg")).toBeNull();
  });

  it("US-QS-32 · P-10 a profile that cannot be read says so with its retry and leaves the action in place", async () => {
    show([], true);
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflegeprofil bearbeiten" })).toBeTruthy();
  });

  it("US-QS-32 the profile of another species does not show: only the entry of this plant's species", async () => {
    show([{ ...entry(), speciesId: "other" } as CareProfileEntry]);
    await screen.findByText("Pflegeprofil: unbekannt");
    expect(screen.queryAllByRole("listitem")).toEqual([]);
  });
});

describe("US-QS-14 · DS-52 the values of the care profile hold their room while they load", () => {
  it("US-QS-14 the skeleton stands at once and has as many rows as the loaded facts, in the same group", () => {
    show([entry()]);
    // No wait: the first render already draws the rows (DS-57, skeletonAtOnce for a tab the keeper opened).
    const skeleton = screen.getByRole("status");
    expect(skeleton.querySelectorAll("li")).toHaveLength(profileFacts(entry(), []).length);
  });

  it("US-QS-14 the loaded facts take the place of the skeleton row for row", async () => {
    show([entry()]);
    const rowsWhileLoading = screen.getByRole("status").querySelectorAll("li").length;
    await screen.findAllByText("Katalog gilt");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(rowsWhileLoading);
  });
});
