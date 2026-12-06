// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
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
const MEASURED = card({
  lastMeasurement: { date: "2026-10-01", value: 12, quality: "healthy", note: null },
});

const client = createQueryClient();
const slots = plantSlots("http://api.test", async () => "tok", client);
const sizers = (root: ParentNode) =>
  root.querySelectorAll('div[aria-hidden="true"].invisible > p').length;

describe("US-QS-23 the app tells the growth line whether the plant has a measurement (issue 2384)", () => {
  it("US-QS-23 the growth part gets measured=false for a card without a measurement, and true for one with it", () => {
    const growth = (c: SpecimenCard) =>
      (slots.growth?.(c, { measure: () => undefined }) as ReactElement<{ measured: boolean }>).props
        .measured;
    expect(growth(card())).toBe(false);
    expect(growth(MEASURED)).toBe(true);
  });

  it("US-QS-23 the growth fallback reserves one line for a card without a measurement and every reading for one with it", () => {
    const fallback = (c: SpecimenCard) =>
      sizers(render(<>{slots.growthFallback?.("Lädt …", c)}</>).container);
    expect(fallback(card())).toBe(1);
    cleanup();
    expect(fallback(MEASURED)).toBeGreaterThan(1);
  });
});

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
});
