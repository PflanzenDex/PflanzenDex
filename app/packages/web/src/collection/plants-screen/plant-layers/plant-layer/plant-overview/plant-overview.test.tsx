// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectWholeParts, metaLine } from "@/shared/testing/meta-parts";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { PlantOverview } from "./plant-overview";

const CARD: SpecimenCard = {
  id: "e1",
  name: "Birkenfeige",
  speciesId: "a1",
  marker: null,
  speciesName: "Ficus benjamina",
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
};
const ACCESS = { api: "http://api", token: async () => "tok" };

afterEach(cleanup);

describe("PlantOverview (NFR-13, US-QS-23)", () => {
  const overview = () =>
    render(
      <MemoryRouter>
        <PlantOverview card={CARD} access={ACCESS} onTreat={vi.fn()} />
      </MemoryRouter>,
    );

  it("US-QS-32 · SG-BTN-01 · SG-TOUCH-02 Behandeln and Notizen are the two rows of one group, each with its chevron: a row that opens something is no button", () => {
    overview();
    const treat = screen.getByRole("button", { name: "Behandeln" });
    const notes = screen.getByRole("link", { name: "Notizen" });
    expect(treat.closest("ul")).toBe(notes.closest("ul"));
    expect(notes.getAttribute("href")).toBe("/?page=notes");
    for (const row of [treat, notes]) {
      expect(row.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      expect(row.className).not.toContain("bg-primary");
    }
  });

  it("US-QS-23 · issue 2424 the overview holds no quick action: Messen, Gießen and Foto stand under the title of the layer", () => {
    overview();
    for (const name of [/^Messen/, /^Gießen/, /^Foto/])
      expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("NFR-13 the column does not grow with its widest row, and the measurement may move below the photo", () => {
    overview();
    const treat = screen.getByRole("button", { name: "Behandeln" });
    const column = treat.closest("ul")?.parentElement?.parentElement as HTMLElement;
    expect(column.className.split(" ")).toContain("grid-cols-[minmax(0,1fr)]");
    const measurement = screen.getByText("noch keine Messung").parentElement as HTMLElement;
    expect(measurement.className.split(" ")).toEqual(
      expect.arrayContaining(["min-w-min", "flex-1"]),
    );
    expect((measurement.parentElement as HTMLElement).className.split(" ")).toContain("flex-wrap");
  });

  it("US-QS-15 · SG-FEED-05 · issue 2536 the 'Art · Status' line is a plain line: the result of Gießen has no cell here and nothing hides the line", () => {
    overview();
    const facts = screen.getByText(metaLine("Art: Ficus benjamina · Status: Pflanze"));
    expect(facts.className.split(" ")).not.toContain("invisible");
    expect(facts.className).not.toContain("group-has");
    expect(facts.parentElement?.className.split(" ")).not.toContain("group");
    // Nothing is in the line next to its state and its facts: no empty box that a result is drawn into.
    expect(facts.nextElementSibling).toBeNull();
    expect(facts.parentElement?.querySelector("div")).toBeNull();
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the 'Art · Status' line breaks only between its parts: the species and the status are one part each (issue 2675)", () => {
    setViewportWidth(360);
    overview();
    expectWholeParts(screen.getByText(metaLine("Art: Ficus benjamina · Status: Pflanze")), [
      "Art: Ficus benjamina ·",
      "Status: Pflanze",
    ]);
  });

  it("US-QS-23 shows the texts of the table, with unknown values as unbekannt", () => {
    overview();
    expect(screen.getByRole("button", { name: "Behandeln" }).textContent).toBe("Behandeln");
    expect(screen.getByText("Trend: unbekannt")).toBeTruthy();
    expect(screen.getByText(metaLine("Art: Ficus benjamina · Status: Pflanze"))).toBeTruthy();
    expect(screen.getByText("Qualität:", { exact: false })).toBeTruthy();
  });
});
