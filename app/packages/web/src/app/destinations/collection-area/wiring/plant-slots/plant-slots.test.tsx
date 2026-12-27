// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense, type ReactElement } from "react";
import { MemoryRouter } from "react-router";
import type { ArchivedEntry, MeasurementView, SpecimenCard } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { plantSlots } from "./plant-slots";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (extra: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Aloe",
  speciesId: "a1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
  ...extra,
});

const client = createQueryClient();
const slots = plantSlots("http://api.test", async () => "tok", client);

describe("US-QS-32 · #1968 M2 the app tells the care part whether the plant can have a care phase", () => {
  it("US-QS-32 a plant gets its phase section, a cutting does not: core gives a cutting no phase (FR-PHA-04)", () => {
    const phase = (c: SpecimenCard) =>
      (slots.care?.(c, { measure: () => undefined }) as ReactElement<{ phase: boolean }>).props
        .phase;
    expect(phase(card())).toBe(true);
    expect(phase(card({ status: "cutting" }))).toBe(false);
  });
});

describe("US-ONB-07 · US-QS-23 the app starts the hint request before the plant layer opens (issue 2384)", () => {
  it("US-ONB-07 · US-QS-23 the hint prefetch fills the query cache with the answer for the occasions that apply", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        urls.push(String(url));
        return new Response(JSON.stringify({ hint: "first_plant_saved", guideEnded: false }), {
          status: 200,
        });
      }),
    );
    slots.hintPrefetch?.(["first_plant_saved", "first_measurement"]);
    await vi.waitFor(() =>
      expect(
        client.getQueryData(["onboarding", "hints", "first_plant_saved,first_measurement"]),
      ).toEqual({
        hint: "first_plant_saved",
        guideEnded: false,
      }),
    );
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("/onboarding/hints?");
    expect(decodeURIComponent(urls[0] ?? "")).toContain(
      "applicable=first_plant_saved,first_measurement",
    );
  });
});

describe("US-QS-32 · SG-FEED-05 the app hands the result place of the plant layer to 'Gießen' (issue 2462)", () => {
  it("US-QS-32 · SG-FEED-05 the water slot passes the result host of its context to the action, and none when the context has none", () => {
    const host = document.createElement("div");
    const water = (ctx: { measure: () => void; resultHost?: HTMLElement | null }) =>
      (slots.water?.(card(), ctx) as ReactElement<{ resultHost: HTMLElement | null }>).props
        .resultHost;
    expect(water({ measure: () => undefined, resultHost: host })).toBe(host);
    expect(water({ measure: () => undefined })).toBeNull();
  });

  it("US-QS-32 · US-MON-05 the water slot passes the place in 'Überblick' for 'Zuletzt gegossen' too, and none when the context has none (issue 3110)", () => {
    const host = document.createElement("div");
    const water = (ctx: { measure: () => void; lastHost?: HTMLElement | null }) =>
      (slots.water?.(card(), ctx) as ReactElement<{ lastHost: HTMLElement | null }>).props.lastHost;
    expect(water({ measure: () => undefined, lastHost: host })).toBe(host);
    expect(water({ measure: () => undefined })).toBeNull();
  });
});

describe("US-QS-32 · #1912 the app hands the history of an archived plant to its page, read-only", () => {
  const archived: ArchivedEntry = {
    id: "e9",
    name: "Alter Ficus",
    speciesName: "Birkenfeige",
    caughtAt: "2026-01-05",
    archivedAt: "2026-10-02",
    archivedReason: "eingegangen",
  };
  const measured = (n: number) => ({
    id: `m${n}`,
    specimenId: "e9",
    date: `2026-09-0${n}`,
    value: 10 + n,
    quality: "healthy" as const,
    note: n === 2 ? "Neuer Trieb" : null,
    ratedBy: "keeper" as const,
    photo: null,
  });
  const view = (measurements: ReturnType<typeof measured>[]): MeasurementView => ({
    specimenId: "e9",
    status: "archived",
    growthMeasure: "rosette_diameter",
    etiolationSigns: null,
    measurements,
    last: null,
    lastRating: null,
    growth: { count: measurements.length, ratePerYear: null, trend: null, signal: null },
  });
  const show = (measurements: ReturnType<typeof measured>[]) => {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        asked.push(new URL(String(url)).pathname);
        return Response.json(view(measurements), { status: 200 });
      }),
    );
    render(
      <MemoryRouter>
        <Suspense fallback={null}>{slots.archivedHistory?.(archived)}</Suspense>
      </MemoryRouter>,
    );
    return asked;
  };

  it("US-QS-32 · #1912 the readings of this plant stand as entries, newest first, with no button of a write", async () => {
    const asked = show([measured(2), measured(1)]);
    const list = await screen.findByRole("grid", { name: "Messungen und Fotos" });
    expect(within(list).getAllByRole("row")).toHaveLength(2);
    expect(screen.getByText("Neuer Trieb")).toBeTruthy();
    expect(asked).toEqual(["/specimens/e9/measurements"]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-32 · #1912 · P-08 a plant that was never measured says so in one line and offers no measuring", async () => {
    show([]);
    expect(await screen.findByText("Noch keine Messung.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("US-ACH-05 the app hands the growth since the first reading to the plant page (#3335)", () => {
  it("US-ACH-05 the slot shows the figure of the growth answer of the plant", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        urls.push(String(url));
        const latest = { kind: "moment", since: "2026-08-01", growth: 3, ratePerYear: 12 };
        return Response.json({ calmMode: false, latest: { ...latest, record: null }, records: [] });
      }),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Suspense fallback={null}>
          {slots.growthSince?.(card(), { measure: () => undefined })}
        </Suspense>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/cm seit/, {}, { timeout: 5000 })).toBeTruthy();
    expect(urls).toEqual(["http://api.test/achievements/growth/e1"]);
  });
});
