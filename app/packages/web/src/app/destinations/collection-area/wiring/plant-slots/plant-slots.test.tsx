// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { Suspense, type ReactElement } from "react";
import { MemoryRouter } from "react-router";
import type { ArchivedEntry, MeasurementView, SpecimenCard } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { plain } from "@/shared/testing/plain-text";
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

  it("US-QS-14 · DS-52 the shape of the part while its chunk loads has the phase section only for a plant too (#1646)", () => {
    const phase = (c: SpecimenCard) =>
      (slots.careFallback?.("Lädt …", c) as ReactElement<{ phase: boolean }>).props.phase;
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

describe("US-VAR-08 the app wires the warning of a variegated plant", () => {
  it("US-VAR-08 the warning slot asks for the events of the plant of the card and keeps the content", () => {
    const content = <p>Inhalt</p>;
    const provided = slots.warning?.(card({ id: "e7" }), content) as ReactElement<{
      children: ReactElement<{ specimenId: string; children: unknown }>;
    }>;
    const gate = provided.props.children;
    expect(gate.props.specimenId).toBe("e7");
    expect(gate.props.children).toBe(content);
  });

  it("US-VAR-08 the source of a warning opens its page in a new tab, with the registered link (F-0045)", async () => {
    const source = {
      about: "Grüne Triebe",
      name: "Royal Horticultural Society (englisch)",
      url: "https://www.rhs.org.uk/problems/reversion",
      retrievedAt: "2026-12-31",
    };
    const risk = { kind: "green_leaves", finding: "Grün.", risk: "Risiko.", step: "Schritt." };
    const view = {
      specimenId: "e1",
      variegated: true,
      keeperOff: false,
      events: [],
      warning: { risks: [{ ...risk, sources: [source] }] },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => Response.json(view)),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Suspense fallback={null}>{slots.warning?.(card(), <p>Inhalt</p>)}</Suspense>
      </QueryClientProvider>,
    );
    const link = await screen.findByRole("link", { name: source.name });
    expect(link.getAttribute("href")).toBe(source.url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.querySelector("svg")).not.toBeNull();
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
  const show = (measurements: ReturnType<typeof measured>[], events: unknown[] = []) => {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        asked.push(path);
        const variegation = { specimenId: "e9", variegated: true, keeperOff: false, events };
        const body = path.endsWith("/variegation-events") ? variegation : view(measurements);
        return Response.json(body, { status: 200 });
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
    expect(asked.sort()).toEqual([
      "/specimens/e9/measurements",
      "/specimens/e9/variegation-events",
    ]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-VAR-07 · US-QS-32 logged variegation events stand behind the switch, with no button of a write", async () => {
    show(
      [measured(1)],
      [
        {
          id: "00000000-0000-4000-8000-000000000001",
          specimenId: "e9",
          date: "2026-09-03",
          type: "half_moon_leaf",
          note: null,
          photo: null,
          createdAt: "2026-09-03T08:00:00.000000Z",
        },
      ],
    );
    await userEvent.setup().click(await screen.findByRole("button", { name: "Panaschierung" }));
    expect(await screen.findByText("Halbmondblatt")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Blätter" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Ereignis/ })).toBeNull();
  });

  it("US-QS-32 · #1912 · P-08 a plant that was never measured says so in one line and offers no measuring", async () => {
    show([]);
    expect(await screen.findByText("Noch keine Messung.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("US-ACH-05 the app hands the growth since the first reading to the plant page (#3335, #3347)", () => {
  const FIGURE = { since: "2026-01-02", growth: 3 };
  // Only the calm mode setting may be read, and it answers only when a case says so: whatever is not there at the first
  // paint would arrive later and move the page (DS-54).
  const show = async (shown: SpecimenCard, calmMode?: boolean) => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>((url) => {
        urls.push(String(url));
        return calmMode === undefined
          ? new Promise<Response>(() => undefined)
          : Promise.resolve(new Response(JSON.stringify({ calmMode }), { status: 200 }));
      }),
    );
    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <Suspense fallback={null}>
          {slots.growthSince?.(shown, { measure: () => undefined })}
        </Suspense>
      </QueryClientProvider>,
    );
    const firstPaint = plain(container.textContent ?? "");
    // Time for a lazy part and for a request of its own to start and answer.
    await act(async () => {
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    return { container, firstPaint, urls };
  };

  it("US-ACH-05 · DS-54 the figure of the card stands at the first paint and no growth is asked for", async () => {
    const { container, firstPaint, urls } = await show(card({ growthFigure: FIGURE }));
    expect(firstPaint).toBe("3 cm gewachsen seit 02.01.2026");
    expect(plain(container.textContent ?? "")).toBe("3 cm gewachsen seit 02.01.2026");
    expect(urls).toEqual(["http://api.test/achievements/settings"]);
  });

  it("US-ACH-05 · SG-FEED-05 the line is plain text, with no live region that would announce it again", async () => {
    const { container } = await show(card({ growthFigure: FIGURE }), false);
    expect(container.querySelector("p")?.textContent).toContain("gewachsen seit");
    expect(container.querySelector("[aria-live], [role='status']")).toBeNull();
  });

  it("US-ACH-05 · DS-54 · P-08 without a figure the plant page takes no room and asks for nothing that could add one later", async () => {
    const { container, urls } = await show(card());
    expect(container.innerHTML).toBe("");
    expect(urls).toEqual([]);
  });

  it("US-ACH-05 · US-ACH-08 a card read before calm mode was switched on shows no figure once calm mode is known", async () => {
    const { container } = await show(card({ growthFigure: FIGURE }), true);
    expect(container.innerHTML).toBe("");
  });
});
