// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CareProfilePage } from "./plant-care-tab";

// The own care profile loads as a lazy part: until `gate.release` runs, it suspends like a chunk that is still on its way.
const gate = vi.hoisted(() => {
  const state: { done: boolean; ready: Promise<void>; release: () => void } = {
    done: false,
    ready: Promise.resolve(),
    release: () => undefined,
  };
  state.ready = new Promise<void>((resolve) => {
    state.release = () => {
      state.done = true;
      resolve();
    };
  });
  return state;
});

vi.mock("../../../../care-profile-page/care-profile-page", () => ({
  CareProfileSection: () => {
    if (!gate.done) throw gate.ready;
    return <p>Pflegeprofil-Inhalt</p>;
  },
}));

// The lazy part is loaded before the test (#444, the pattern of collection-area.test.tsx).
beforeAll(async () => {
  await import("../../../../care-profile-page/care-profile-page");
}, 30_000);

afterEach(cleanup);

const card = (): SpecimenCard => ({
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
});

describe("US-QS-14 issue 1784 · the care profile page shows the shape of the profile while it loads", () => {
  it("US-QS-14 issue 1784 · the page shows the profile's shape at once, not a bare status text, then the profile (DS-57)", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter>
        <CareProfilePage
          card={card()}
          access={{ api: "http://api", token: async () => "tok" }}
          back={{ label: "Zurück zu Aloe", onBack: () => undefined }}
        />
      </MemoryRouter>,
    );
    // The keeper opened the page on purpose: its shape stands at once, with no delay (DS-57).
    // The profile's status is found by its own text: a status of another lazy part must not stand in for it.
    const label = screen.getByText("Pflegeprofil wird geladen …");
    const status = label.closest<HTMLElement>('[role="status"]');
    expect(status).not.toBeNull();
    const shape = status as HTMLElement;
    expect(shape.textContent).toBe("Pflegeprofil wird geladen …");
    expect(shape.querySelectorAll(".animate-pulse").length).toBeGreaterThan(3);
    // The profile's status is the only one on screen, as the first status was before this wait by text.
    expect(screen.getAllByRole("status")).toEqual([shape]);
    await act(async () => gate.release());
    expect(await screen.findByText("Pflegeprofil-Inhalt")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("US-BES-09 · issue 3272 the care profile page names a plant once", () => {
  const FICUS = {
    speciesName: "Ficus benjamina",
    speciesLatinName: "Ficus benjamina",
    speciesGermanName: "Birkenfeige",
  };
  const show = (plant: Partial<SpecimenCard>) =>
    render(
      <MemoryRouter>
        <CareProfilePage
          card={{ ...card(), ...FICUS, ...plant }}
          access={{ api: "http://api", token: async () => "tok" }}
          back={{ label: "Zurück", onBack: () => undefined }}
        />
      </MemoryRouter>,
    );

  it("US-BES-09 · issue 3272 a plant without its own name has no name line: the card below is headed by it", () => {
    show({ name: "Birkenfeige" });
    expect(screen.queryByText("Birkenfeige")).toBeNull();
  });

  it("US-BES-09 · issue 3272 without a German name the card is headed by the Latin name, which no line repeats", () => {
    show({ name: "Ficus benjamina", speciesGermanName: null });
    expect(screen.queryByText("Ficus benjamina")).toBeNull();
  });

  it.each(["Benji", "Birkenfeige – rot"])(
    "US-BES-09 · issue 3272 a plant with its own name '%s' is still named under the title",
    (name) => {
      show({ name });
      expect(screen.getByText(name)).toBeTruthy();
    },
  );
});
