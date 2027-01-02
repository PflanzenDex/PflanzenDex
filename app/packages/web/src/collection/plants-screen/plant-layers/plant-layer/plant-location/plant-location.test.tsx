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
    ).toBe("/collection/species/a1?page=care-profile&field=lichtbedarf");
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

  it("US-QS-32 · F-0042 a plant that stands at 'Regal Süd' shows it selected, and the button says why it waits", async () => {
    const { select, button, onLocate } = show("Regal Süd");
    expect(select.value).toBe("s1");
    // It waits, but it keeps the focus: a button that turns `disabled` after the write would drop it to the body.
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    await userEvent.click(button);
    expect(onLocate).not.toHaveBeenCalled();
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
    expect(button.getAttribute("aria-disabled")).toBeNull();
    expect(screen.queryByText("Wähle einen anderen Standort.")).toBeNull();
    await userEvent.click(button);
    expect(onLocate).toHaveBeenCalledWith("s2", expect.stringContaining("Flur"));
  });

  it("US-QS-32 · F-0042 · SG-FORM-04 with exactly one location and none set the only choice is preselected and the button enabled", () => {
    const { select, button } = show(null, [SHELF]);
    expect(select.value).toBe("s1");
    expect(button.getAttribute("aria-disabled")).toBeNull();
    expect(screen.queryByText(/^Wähle einen/)).toBeNull();
  });

  it("US-QS-32 · F-0042 with several locations and none set nothing is preselected, and the button says what to do", () => {
    const { select, button } = show(null);
    expect(select.value).toBe("");
    expect(button.getAttribute("aria-disabled")).toBe("true");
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

describe("US-QS-32 · #1889 F-0042 the select follows the plant, compares by id, and says what a clipped value is", () => {
  const SHELF = { id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" as const };
  const HALL = { id: "s2", name: "Flur", lightZoneId: null, kind: "indoor" as const };
  const view = (
    location: string | null,
    locations: (typeof SHELF)[],
    onLocate = vi.fn(async () => null),
  ) => (
    <MemoryRouter>
      <PlantLocation
        card={{ ...CARD, location }}
        locations={locations}
        onLocate={onLocate}
        onManage={vi.fn()}
      />
    </MemoryRouter>
  );

  it("US-QS-32 two locations with one name: the second stays selectable, only the one the plant stands at is 'the same'", async () => {
    const twin = { ...SHELF, id: "s3" };
    const onLocate = vi.fn(async () => null);
    render(view("Regal Süd", [SHELF, twin], onLocate));
    const select = screen.getByRole<HTMLSelectElement>("combobox");
    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: "Standort setzen: Birkenfeige",
    });
    expect(select.value).toBe("s1");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await userEvent.selectOptions(select, "s3");
    expect(button.getAttribute("aria-disabled")).toBeNull();
    await userEvent.click(button);
    expect(onLocate).toHaveBeenCalledWith("s3", expect.any(String));
  });

  it("US-QS-32 a location written elsewhere (the card has a new one) takes the select with it: it starts on the new location again", async () => {
    const { rerender } = render(view("Regal Süd", [SHELF, HALL]));
    const select = screen.getByRole<HTMLSelectElement>("combobox");
    await userEvent.selectOptions(select, "s2");
    expect(select.value).toBe("s2");
    // The write came back: the plant now stands at "Flur". The choice is the current location, and the button waits again.
    rerender(view("Flur", [SHELF, HALL]));
    expect(screen.getByRole<HTMLSelectElement>("combobox").value).toBe("s2");
    expect(
      screen.getByRole("button", { name: /^Standort setzen/ }).getAttribute("aria-disabled"),
    ).toBe("true");
    expect(screen.getByText("Wähle einen anderen Standort.")).toBeTruthy();
    // A later change of the card from outside (another device) moves the start, not a stale choice.
    rerender(view("Regal Süd", [SHELF, HALL]));
    expect(screen.getByRole<HTMLSelectElement>("combobox").value).toBe("s1");
  });

  it("US-QS-32 · SG-TYPE-05 m3 a location name that the select clips (the ellipsis, issue 1960) is told in full in the line under it; a name that fits adds no line", () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const width = this.getAttribute("style")?.includes("absolute") ? 400 : 0;
        return {
          width,
          height: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        };
      });
    const client = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    render(view("Regal Süd", [SHELF, HALL]));
    expect(screen.getAllByText("Regal Süd", { selector: "p" })).toHaveLength(1);
    cleanup();
    client.mockReturnValue(900);
    render(view("Regal Süd", [SHELF, HALL]));
    expect(screen.queryAllByText("Regal Süd", { selector: "p" })).toHaveLength(0);
    rect.mockRestore();
    client.mockRestore();
  });
});

describe("US-QS-32 · SG-SHAPE-07 the tab 'Standort' keeps the gap scale: 24 px between its two parts, 8 px inside each (J0-43)", () => {
  const SHELF = { id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" as const };
  const HALL = { id: "s2", name: "Flur", lightZoneId: null, kind: "indoor" as const };

  it("US-QS-32 the light zone and its button form one part, the select and 'Standort setzen' the other", () => {
    render(
      <MemoryRouter>
        <PlantLocation
          card={{ ...CARD, location: "Regal Süd" }}
          locations={[SHELF, HALL]}
          onLocate={vi.fn(async () => null)}
          onLightZone={vi.fn()}
        />
      </MemoryRouter>,
    );
    const zone = screen.getByRole("button", { name: "Lichtzone ändern: Birkenfeige" });
    const set = screen.getByRole("button", { name: "Standort setzen: Birkenfeige" });
    const first = zone.parentElement?.parentElement as HTMLElement;
    const second = set.parentElement?.parentElement as HTMLElement;
    expect(second).not.toBe(first);
    // The two parts are siblings, so the 24 px between them is the column's own.
    expect(second.parentElement).toBe(first.parentElement);
    expect((first.parentElement as HTMLElement).className.split(" ")).toContain("gap-6");
    for (const part of [first, second]) expect(part.className.split(" ")).toContain("gap-2");
  });

  it("US-QS-32 without locations to choose from the tab has one part only and no empty box under it", () => {
    const { container } = render(
      <MemoryRouter>
        <PlantLocation card={CARD} />
      </MemoryRouter>,
    );
    expect(container.firstElementChild?.children).toHaveLength(1);
  });
});
