// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpecimenCard } from "@pflanzendex/core";
import { PlantTile, tileLines, tileState } from "./plant-tile";
import { plain } from "@/shared/testing/plain-text";

afterEach(cleanup);

const card = {
  id: "s1",
  name: "Aloe",
  speciesId: "sp1",
  speciesName: "Aloe",
  marker: null,
  photo: null,
  lightZone: null,
  treatment: null,
  lastMeasurement: null,
} as unknown as SpecimenCard;

/** Shows the address the row leads to, so a test can see that the plant's page opened. */
function Where() {
  const at = useLocation();
  return <output data-testid="where">{at.pathname}</output>;
}

const noPhoto = { api: "http://api", token: async () => "tok" };

describe("US-QS-32 a plant row without a photo shows the drawn placeholder (SG-PHOTO-02)", () => {
  it("US-QS-32 the drawn placeholder stands in the thumbnail, not the bare letter of the name", () => {
    const { container } = render(
      <MemoryRouter>
        <PlantTile card={card} access={noPhoto} />
      </MemoryRouter>,
    );
    expect(container.querySelector("[data-initial]")).toBeNull();
    expect(container.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    expect(screen.getByRole("link", { name: /^Aloe(\s|$)/ })).toBeTruthy();
  });
});

describe("US-QS-32 a plant row: the name wraps to two lines, the meta line wraps too (SG-TYPE-05, SG-LIST-03)", () => {
  it("US-QS-32 a long name is clamped at two lines, not cut at one", () => {
    const long = {
      ...card,
      name: "Philodendron hederaceum Brasil",
      speciesName: "Philodendron hederaceum Brasil",
    } as SpecimenCard;
    render(
      <MemoryRouter>
        <PlantTile card={long} access={noPhoto} />
      </MemoryRouter>,
    );
    const name = screen.getByText("Philodendron hederaceum Brasil");
    expect(name.className).toContain("line-clamp-2");
    expect(name.className).not.toContain("truncate");
  });

  it("US-QS-32 the meta line of a plant wraps and is never cut (issue 2599)", () => {
    render(
      <MemoryRouter>
        <PlantTile card={card} access={noPhoto} />
      </MemoryRouter>,
    );
    const zone = screen.getByText("Lichtzone unbekannt");
    expect(zone.className).not.toContain("truncate");
    expect(zone.className).toContain("[overflow-wrap:break-word]");
  });
});

describe("US-QS-32 the title of a plant is its own name, the species is its meta line (owner answer Q-68)", () => {
  it("US-QS-32 a plant with a marker shows the marker as the title and the species in the meta line", () => {
    const marked = {
      ...card,
      name: "Efeutute – Ableger",
      marker: "Ableger",
      speciesName: "Efeutute",
    } as SpecimenCard;
    expect(tileLines(marked)).toEqual({
      title: "Ableger",
      species: "Efeutute",
      zone: "Lichtzone unbekannt",
    });
    render(
      <MemoryRouter>
        <PlantTile card={marked} access={noPhoto} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /^Ableger(\s|$)/ })).toBeTruthy();
    expect(screen.getByText("Ableger")).toBeTruthy();
  });

  it("US-QS-32 a plant without its own name shows its species as the title and no species again (SG-LIST-07)", () => {
    expect(tileLines(card)).toEqual({
      title: "Aloe",
      species: null,
      zone: "Lichtzone unbekannt",
    });
  });

  it("US-QS-32 the species of a marked plant comes from the name when the card has none (P-10)", () => {
    const odd = {
      ...card,
      name: "Efeutute – Ableger",
      marker: "Ableger",
      speciesName: null,
    } as SpecimenCard;
    expect(tileLines(odd).species).toBe("Efeutute");
  });

  it("US-QS-32 a marker that the name does not carry still is the title, so nothing disappears (P-10)", () => {
    const odd = {
      ...card,
      name: "Efeutute",
      marker: "Ableger",
      speciesName: "Efeutute",
    } as SpecimenCard;
    expect(tileLines(odd).title).toBe("Ableger");
  });

  it("US-QS-32 the accessible name of a plant row is its visible text in order: the title, then the meta line (WCAG 2.5.3)", () => {
    const marked = {
      ...card,
      name: "Efeutute – Ableger",
      marker: "Ableger",
      speciesName: "Efeutute",
    } as SpecimenCard;
    render(
      <MemoryRouter>
        <PlantTile card={marked} access={noPhoto} />
      </MemoryRouter>,
    );
    const row = screen.getByRole("link", {
      name: (name) => plain(name) === "Ableger Efeutute · Lichtzone unbekannt",
    });
    expect(row.getAttribute("aria-labelledby")).toBeNull();
    expect(row.getAttribute("aria-describedby")).toBeNull();
  });
});

describe("US-QS-32 a plant row with an attention state: the meta line breaks between the state and the zone (issue 2606)", () => {
  it("US-QS-32 US-WAC-02 a conspicuous plant shows Auffällig; an open treatment stays the first state", () => {
    const conspicuous = {
      ...card,
      lastMeasurement: { quality: "conspicuous", date: "2026-10-01", value: 24, note: null },
    } as unknown as SpecimenCard;
    expect(tileState(conspicuous)).toEqual({ text: "Auffällig", attention: true });
    const treated = { ...conspicuous, treatment: { reason: "Beobachten" } } as never;
    expect(tileState(treated).text).toBe("Behandeln");
  });

  it("US-QS-32 the state leads the meta line as its own part, and the dot ends it", () => {
    const etiolated = {
      ...card,
      lastMeasurement: { quality: "etiolated", date: "2026-10-01", value: 24, note: null },
    } as unknown as SpecimenCard;
    render(
      <MemoryRouter>
        <PlantTile card={etiolated} access={noPhoto} />
      </MemoryRouter>,
    );
    const row = screen.getByRole("link", { name: /^Aloe(\s|$)/ });
    const parts = Array.from(row.querySelectorAll("[data-meta-part]"));
    // The state and the zone are one part each; no part starts with the dot.
    expect(parts).toHaveLength(2);
    for (const part of parts)
      expect((part.textContent ?? "").trimStart().startsWith("·")).toBe(false);
    expect(parts.slice(0, -1).every((p) => p.textContent?.endsWith("\u00A0·"))).toBe(true);
    expect(plain(row.querySelector("[data-row-meta]")?.textContent)).toMatch(
      /^.+ · Lichtzone unbekannt$/,
    );
  });
});

describe("US-QS-32 a plant row shows at most one trailing element: the attention state (SG-COLOR-04)", () => {
  it("US-QS-32 an open treatment is the trailing warning badge", () => {
    const due = {
      ...card,
      treatment: { reason: "Umtopfen", dueDate: { kind: "today", days: 0, text: "heute" } },
    } as unknown as SpecimenCard;
    render(
      <MemoryRouter>
        <PlantTile card={due} access={noPhoto} />
      </MemoryRouter>,
    );
    const badge = screen.getByText("Behandeln");
    expect(badge.className).toContain("bg-warning");
  });

  it("US-QS-32 a healthy plant shows no trailing element, so the row stays one scan line", () => {
    const healthy = {
      ...card,
      lastMeasurement: { quality: "healthy", date: "2026-10-01", value: 24, note: null },
    } as unknown as SpecimenCard;
    render(
      <MemoryRouter>
        <PlantTile card={healthy} access={noPhoto} />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Gesund")).toBeNull();
    expect(screen.getByRole("link", { name: /^Aloe(\s|$)/ })).toBeTruthy();
  });
});

describe("US-QS-32 · FX-41.2 choosing a plant row opens the page of the plant (US-QS-19)", () => {
  it("US-QS-32 the row is a link to /collection/plant/<id>, and a tap pushes that page", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/collection?view=plants"]}>
        <PlantTile card={card} access={noPhoto} />
        <Where />
      </MemoryRouter>,
    );
    const row = screen.getByRole("link", { name: /^Aloe(\s|$)/ });
    expect(row.getAttribute("href")).toBe("/collection/plant/s1");
    expect(row.getAttribute("aria-haspopup")).toBeNull();
    await user.click(row);
    expect(screen.getByTestId("where").textContent).toBe("/collection/plant/s1");
  });
});

describe("US-QS-32 · issue 2355 a plant row that opens the plant's page shows the chevron (SG-TOUCH-02)", () => {
  const chevronOf = (row: HTMLElement) => row.querySelector("svg.lucide-chevron-right");

  it("US-QS-32 · issue 2355 the row shows the decorative chevron at its trailing edge", () => {
    render(
      <MemoryRouter>
        <PlantTile card={card} access={noPhoto} />
      </MemoryRouter>,
    );
    const row = screen.getByRole("link", { name: /^Aloe(\s|$)/ });
    const icon = chevronOf(row);
    expect(icon).not.toBeNull();
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(row.lastElementChild).toBe(icon);
  });

  it("US-QS-32 · issue 2355 a plant with an open treatment shows it too: the state leads the meta line, no trailing element takes the place", () => {
    const due = {
      ...card,
      treatment: { reason: "Umtopfen", dueDate: { kind: "today", days: 0, text: "heute" } },
    } as unknown as SpecimenCard;
    render(
      <MemoryRouter>
        <PlantTile card={due} access={noPhoto} />
      </MemoryRouter>,
    );
    expect(chevronOf(screen.getByRole("link", { name: /^Aloe(\s|$)/ }))).not.toBeNull();
  });
});

describe("NFR-12 a plant row asks the thumbnail of its photo", () => {
  it("NFR-12 the row requests size=thumb and shows the picture it gets back", async () => {
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        requested.push(String(url));
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob([new Uint8Array([1])]),
        } as Response;
      }),
    );
    URL.createObjectURL = vi.fn(() => "blob:tile");
    const withPhoto = {
      ...card,
      photo: { url: "/specimens/s1/measurements/m1/photo", date: "2026-10-01" },
    } as unknown as SpecimenCard;
    const { container } = render(
      <MemoryRouter>
        <PlantTile card={withPhoto} access={{ api: "http://api", token: async () => "tok" }} />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:tile"),
    );
    expect(requested).toEqual(["http://api/specimens/s1/measurements/m1/photo?size=thumb"]);
    vi.unstubAllGlobals();
  });
});

describe("US-QS-32 · SG-TYPE-06 a plant row sets the scientific name of its species in italics (issue 2175)", () => {
  const latinOnly = {
    ...card,
    name: "Aloe vera",
    speciesName: "Aloe vera",
    speciesLatinName: "Aloe vera",
    speciesGermanName: null,
  } as SpecimenCard;

  function row(of: SpecimenCard) {
    render(
      <MemoryRouter>
        <PlantTile card={of} access={noPhoto} />
      </MemoryRouter>,
    );
  }

  it("US-QS-32 · SG-TYPE-08 without a German name the title of a plant without its own name is italic", () => {
    row(latinOnly);
    expect(screen.getByText("Aloe vera").closest("i")).not.toBeNull();
  });

  it("US-QS-32 · SG-TYPE-08 without a German name the species on the meta line of a named plant is italic", () => {
    row({ ...latinOnly, name: "Aloe vera – Ableger", marker: "Ableger" } as SpecimenCard);
    expect(screen.getByText("Aloe vera").closest("i")).not.toBeNull();
    expect(screen.getByText("Ableger").closest("i")).toBeNull();
  });

  it("US-QS-32 · SG-TYPE-08 the German name is upright, and no scientific name stands beside it", () => {
    row({
      ...latinOnly,
      name: "Echte Aloe – Ableger",
      marker: "Ableger",
      speciesName: "Echte Aloe",
      speciesGermanName: "Echte Aloe",
    } as SpecimenCard);
    const link = screen.getByRole("link");
    expect(link.querySelector("i")).toBeNull();
    expect(plain(link.textContent ?? "")).toContain("Echte Aloe · Lichtzone unbekannt");
    expect(link.textContent).not.toContain("Aloe vera");
  });

  it("US-QS-32 · SG-TYPE-05 an italic species after an attention state stays a part of its own (issue 2606)", () => {
    row({
      ...latinOnly,
      name: "Aloe vera – Ableger",
      marker: "Ableger",
      lastMeasurement: { quality: "etiolated", date: "2026-10-01", value: 24, note: null },
    } as unknown as SpecimenCard);
    const parts = Array.from(screen.getByRole("link").querySelectorAll("[data-meta-part]"));
    expect(parts).toHaveLength(3);
    expect(parts[1]?.querySelector("i")?.textContent).toBe("Aloe vera");
    expect(plain(parts[2]?.textContent ?? "")).toBe("Lichtzone unbekannt");
  });
});
