// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlantLocation } from "./plant-location";

afterEach(cleanup);

const CARD: SpecimenCard = {
  id: "e1",
  name: "Birkenfeige",
  speciesId: "a1",
  marker: null,
  speciesName: "Ficus benjamina",
  status: "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  moreTreatments: 0,
  provenance: null,
};

describe("US-LIC-01 the plant card names the next step of an unknown light need (P-09)", () => {
  it("US-LIC-01: Given a species without lux need and no zone, when the location is shown, then Lichtbedarf eintragen links to its care profile", () => {
    render(
      <MemoryRouter>
        <PlantLocation card={{ ...CARD, lightNeedUnknown: true }} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Lichtzone: unbekannt")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Lichtbedarf eintragen für „Ficus benjamina“" })
        .getAttribute("href"),
    ).toBe("/collection/species/a1?sheet=care");
  });

  it("US-LIC-01: Given a known light need, when the location is shown, then no next step is named", () => {
    render(
      <MemoryRouter>
        <PlantLocation card={CARD} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link", { name: /Lichtbedarf eintragen/ })).toBeNull();
  });
});

describe("US-QS-32 the location and the light zone are field values at 16 px (SG-TYPE-02)", () => {
  it("US-QS-32 'Standort' and 'Lichtzone' show their value in the primary text size and colour", () => {
    render(
      <MemoryRouter>
        <PlantLocation card={{ ...CARD, location: "Regal Süd" }} />
      </MemoryRouter>,
    );
    for (const label of [/^Standort:/, /^Lichtzone:/]) {
      const line = screen.getByText(label);
      expect(line.className).toContain("text-base");
      expect(line.className).toContain("text-foreground");
      expect(line.className).not.toContain("text-sm");
    }
  });
});

describe("US-QS-32 · #1889 F-0042 the location select starts on the current location; 'Standort setzen' is enabled for a choice or says why not (SG-BTN-05)", () => {
  const SHELF = { id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" as const };
  const HALL = { id: "s2", name: "Flur", lightZoneId: null, kind: "indoor" as const };
  const show = (
    location: string | null,
    locations = [SHELF, HALL],
    onLocate = vi.fn(async () => null),
  ) => {
    render(
      <MemoryRouter>
        <PlantLocation
          card={{ ...CARD, location }}
          locations={locations}
          onLocate={onLocate}
          onManage={vi.fn()}
        />
      </MemoryRouter>,
    );
    return {
      select: screen.getByRole<HTMLSelectElement>("combobox"),
      button: screen.getByRole<HTMLButtonElement>("button", {
        name: "Standort setzen: Birkenfeige",
      }),
      onLocate,
    };
  };

  it("US-QS-32 · F-0042 a plant that stands at 'Regal Süd' shows it selected, and the button says why it waits", () => {
    const { select, button } = show("Regal Süd");
    expect(select.value).toBe("s1");
    expect(button.disabled).toBe(true);
    const reason = screen.getByText("Wähle einen anderen Standort.");
    expect(button.getAttribute("aria-describedby")).toBe(reason.id);
  });

  it("US-QS-32 · F-0042 · Q14 the separate line 'Standort: Regal Süd' is dropped: the select holds the location once", () => {
    show("Regal Süd");
    expect(screen.queryByText(/^Standort:/)).toBeNull();
  });

  it("US-QS-32 · F-0042 choosing another location enables the button, the reason goes, and the write is sent", async () => {
    const { select, button, onLocate } = show("Regal Süd");
    await userEvent.selectOptions(select, "s2");
    expect(button.disabled).toBe(false);
    expect(screen.queryByText("Wähle einen anderen Standort.")).toBeNull();
    await userEvent.click(button);
    expect(onLocate).toHaveBeenCalledWith("s2", expect.stringContaining("Flur"));
  });

  it("US-QS-32 · F-0042 · SG-FORM-04 with exactly one location and none set the only choice is preselected and the button enabled", () => {
    const { select, button } = show(null, [SHELF]);
    expect(select.value).toBe("s1");
    expect(button.disabled).toBe(false);
    expect(screen.queryByText(/^Wähle einen/)).toBeNull();
  });

  it("US-QS-32 · F-0042 with several locations and none set nothing is preselected, and the button says what to do", () => {
    const { select, button } = show(null);
    expect(select.value).toBe("");
    expect(button.disabled).toBe(true);
    expect(screen.getByText("Wähle einen Standort.").id).toBe(
      button.getAttribute("aria-describedby"),
    );
  });

  it("US-QS-32 · #1967 F-0196 the visible label is 'Standort', which does not repeat the plant's name; the accessible name still names it", () => {
    const { select } = show("Regal Süd");
    expect(screen.getByText("Standort", { selector: "label" })).toBeTruthy();
    expect(select.getAttribute("aria-label")).toBe("Standort für „Birkenfeige“");
  });

  it("US-QS-32 · P-08 without a select (no location of the account) the line 'Standort: unbekannt' stays, so the fact is told once", () => {
    render(
      <MemoryRouter>
        <PlantLocation card={CARD} locations={[]} onLocate={vi.fn()} onManage={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Standort: unbekannt")).toBeTruthy();
  });
});
