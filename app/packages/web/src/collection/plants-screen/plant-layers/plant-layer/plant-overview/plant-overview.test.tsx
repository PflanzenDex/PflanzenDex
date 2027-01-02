// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { factRows } from "@/shared/testing/fact-rows";
import { isTinted } from "@/shared/ui/button.roles";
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

  it("US-QS-32 · SG-BTN-01 · SG-TOUCH-02 · m8 SG-COPY-02 'Behandlung planen' acts in place: a tinted button without a chevron; Notizen alone is the row that pushes a page, with its chevron", () => {
    overview();
    const treat = screen.getByRole("button", { name: "Behandlung planen" });
    const notes = screen.getByRole("link", { name: "Notizen" });
    expect(isTinted(treat)).toBe(true);
    expect(treat.querySelector("svg")).toBeNull();
    // The button is no row of the group: only the row that opens a page stands in the list, so a chevron never promises a view.
    expect(treat.closest("ul")).toBeNull();
    expect(within(notes.closest("ul") as HTMLElement).getAllByRole("listitem")).toHaveLength(1);
    expect(notes.getAttribute("href")).toBe("/?page=notes");
    expect(notes.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-VAR-03 the plant page of an entry that took over another says under which name it was listed before", () => {
    render(
      <MemoryRouter>
        <PlantOverview
          card={{ ...CARD, formerNames: ["Ficus benjamina 'Alt'"] }}
          access={ACCESS}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Früher als/, { selector: "p" }).textContent).toBe(
      "Früher als Ficus benjamina 'Alt' geführt",
    );
  });

  it("US-QS-32 · m8 'Behandlung planen' selects the tab Pflege through the handler of the page", async () => {
    const onTreat = vi.fn();
    render(
      <MemoryRouter>
        <PlantOverview card={CARD} access={ACCESS} onTreat={onTreat} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Behandlung planen" }));
    expect(onTreat).toHaveBeenCalledOnce();
  });

  it("US-QS-32 · US-QS-23 the chips open the overview, then the calm note, then the photo: the page puts nothing between the row and the tabs (owner decision 2026-12-22)", () => {
    render(
      <MemoryRouter>
        <PlantOverview
          card={CARD}
          access={ACCESS}
          note={<p role="note">Miss sie.</p>}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    const chips = screen.getByRole("list", { name: "Auf einen Blick" });
    expect(chips.parentElement?.firstElementChild).toBe(chips);
    expect(chips.nextElementSibling).toBe(screen.getByRole("note"));
    expect(within(chips).getByText("Zone 3")).toBeTruthy();
    expect(within(chips).getByText("Regal Süd")).toBeTruthy();
  });

  it("US-QS-23 · P-08 an unknown zone and location read unbekannt in the chips, and an open treatment has its own chip", () => {
    render(
      <MemoryRouter>
        <PlantOverview
          card={{
            ...CARD,
            lightZone: null,
            lightZoneSource: null,
            location: null,
            treatment: { reason: "Neem", dueDate: { kind: "soon", days: 2, text: "in 2 Tg." } },
          }}
          access={ACCESS}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    const chips = screen.getByRole("list", { name: "Auf einen Blick" });
    expect(within(chips).getByText("Zone unbekannt")).toBeTruthy();
    expect(within(chips).getByText("Standort unbekannt")).toBeTruthy();
    expect(within(chips).getByText("Behandeln")).toBeTruthy();
  });

  it("US-QS-32 · SG-SHAPE-07 the blocks of the overview stand 12 px apart and the chips 8 px: no gap off the scale (J0-10)", () => {
    overview();
    const chips = screen.getByRole("list", { name: "Auf einen Blick" });
    expect(chips.className.split(" ")).toContain("gap-2");
    const column = chips.parentElement as HTMLElement;
    expect(column.className.split(" ")).toContain("gap-3");
    expect(column.innerHTML).not.toMatch(/gap-1\.5/);
  });

  it("US-QS-23 · issue 2424 the overview holds no quick action: Messen, Gießen and Foto stand under the title of the layer", () => {
    overview();
    for (const name of [/^Messen/, /^Gießen/, /^Foto/])
      expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("NFR-13 the column does not grow with its widest row, and the measurement may move below the photo", () => {
    overview();
    const notes = screen.getByRole("link", { name: "Notizen" });
    const column = notes.closest("ul")?.parentElement?.parentElement as HTMLElement;
    expect(column.className.split(" ")).toEqual(expect.arrayContaining(["flex-col", "min-w-0"]));
    const measurement = screen.getByText("noch keine Messung").parentElement
      ?.parentElement as HTMLElement;
    expect(measurement.className.split(" ")).toEqual(
      expect.arrayContaining(["min-w-min", "flex-1"]),
    );
    expect((measurement.parentElement as HTMLElement).className.split(" ")).toContain("flex-wrap");
  });

  it("US-QS-23 · US-QS-32 · #2200 the facts stand as one group of label and value rows: no ' · ' joins two of them", () => {
    render(
      <MemoryRouter>
        <PlantOverview
          card={{
            ...CARD,
            treatment: { reason: "Neem", dueDate: { kind: "soon", days: 2, text: "in 2 Tg." } },
            moreTreatments: 1,
            provenance: { from: "Ben", date: "2026-10-10T10:00:00.000Z" },
          }}
          access={ACCESS}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    // One group on the group surface, as the row "Notizen" stands on it (SG-LIST-12); no bare grid of facts.
    expect(document.querySelector("dl")).toBeNull();
    const group = screen.getByText("Behandlung").closest("ul") as HTMLElement;
    expect(within(group).getAllByRole("listitem")).toHaveLength(4);
    // A group of the shared part: its own surface on a page, flat on a card (SG-SHAPE-06).
    expect(group.className.split(" ")).toEqual(
      expect.arrayContaining(["not-flat:rounded-card", "bg-card"]),
    );
    expect(factRows()).toEqual([
      ["Behandlung", "Neem in 2 Tg. +1 weitere"],
      ["Art", "Ficus benjamina"],
      ["Status", "Pflanze"],
      ["Erhalten von", "Ben am 10.10.2026"],
    ]);
    expect(document.body.textContent).not.toContain("·");
  });

  it("US-QS-23 · #2200 the parts of the treatment are text of the value, so they keep the alignment of their row; the due state stays whole", () => {
    render(
      <MemoryRouter>
        <PlantOverview
          card={{
            ...CARD,
            treatment: { reason: "Neem", dueDate: { kind: "soon", days: 2, text: "in 2 Tg." } },
            moreTreatments: 1,
          }}
          access={ACCESS}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    const value = screen.getByText("Neem").parentElement as HTMLElement;
    expect(value.className.split(" ")).toContain("@min-[18rem]:text-right");
    for (const part of [screen.getByText("in 2 Tg."), screen.getByText("+1 weitere")])
      expect(part.className.split(" ")).toContain("inline-block");
  });

  it("US-QS-23 · US-QS-32 · #2200 the recorded facts of another area stand in the same group, after the species and the status, which stay above the fold of a phone", () => {
    render(
      <MemoryRouter>
        <PlantOverview
          card={CARD}
          access={ACCESS}
          facts={(show) => show([{ label: "Topf", value: "Terrakotta" }])}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(factRows()).toEqual([
      ["Behandlung", "keine offene"],
      ["Art", "Ficus benjamina"],
      ["Status", "Pflanze"],
      ["Topf", "Terrakotta"],
    ]);
  });

  it("US-QS-32 · SG-TYPE-02 (#1868) a value of the group is the value of its row, body text from a phone row on, not a meta line", () => {
    overview();
    const value = screen.getByText("keine offene");
    expect(value.className.split(" ")).toContain("@min-[18rem]:text-base");
    expect(value.hasAttribute("data-row-meta")).toBe(false);
  });

  it("US-QS-23 shows the texts of the table, with unknown values as unbekannt", () => {
    overview();
    expect(screen.getByRole("button", { name: "Behandlung planen" }).textContent).toBe(
      "Behandlung planen",
    );
    expect(screen.getByText("noch keine Messung")).toBeTruthy();
    // The state has no line of its own: its quality is told by the measurement, its treatment by the row "Behandlung" (Q14).
    expect(screen.queryByText("Qualität:", { exact: false })).toBeNull();
  });

  const speciesRow = (card: SpecimenCard) => {
    const view = render(
      <MemoryRouter>
        <PlantOverview card={card} access={ACCESS} onTreat={vi.fn()} />
      </MemoryRouter>,
    );
    const row = factRows(view.container).find(([label]) => label === "Art");
    view.unmount();
    return row?.[1] ?? null;
  };

  it("US-QS-32 · #1967 F-0196 · Q14 'Art' shows only where the plant has a name of its own: under the name of its species the group has no such row", () => {
    expect(speciesRow({ ...CARD, name: "Ficus benjamina" })).toBeNull();
  });

  it("US-QS-32 · M4 · SG-LIST-07 a plant with a name of its own whose title already names the species ('Echte Aloe – Zweite') has no row 'Art'", () => {
    expect(
      speciesRow({ ...CARD, name: "Echte Aloe – Zweite", speciesName: "Echte Aloe" }),
    ).toBeNull();
  });

  it("US-QS-32 · M4 the species is told where the title does not hold it: 'Birkenfeige' of 'Ficus benjamina', and the comparison ignores case and spaces", () => {
    expect(speciesRow(CARD)).toBe("Ficus benjamina");
    expect(
      speciesRow({ ...CARD, name: "  ficus  BENJAMINA – rot", speciesName: "Ficus benjamina" }),
    ).toBeNull();
  });

  it("US-QS-32 · #1967 F-0196 · P-08 a plant whose species is unknown still says 'unbekannt' in the row 'Art'", () => {
    expect(speciesRow({ ...CARD, speciesName: null })).toBe("unbekannt");
  });

  it("US-QS-32 · #1967 F-0196 · Q14 a plant without a measurement says 'noch keine Messung' once: no growth line and no trend line repeat it", () => {
    render(
      <MemoryRouter>
        <PlantOverview
          card={CARD}
          access={ACCESS}
          growth={<p>Wachstum: noch keine Messung</p>}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/noch keine Messung/)).toHaveLength(1);
    expect(screen.queryByText(/Trend:/)).toBeNull();
  });

  it("US-QS-23 · #1967 a plant with a measurement shows its growth line from the slot, and 'Wachstum: unbekannt' without one", () => {
    const measured = {
      ...CARD,
      lastMeasurement: { date: "2026-10-01", value: 12, quality: "healthy" as const, note: null },
    };
    const { unmount } = render(
      <MemoryRouter>
        <PlantOverview
          card={measured}
          access={ACCESS}
          growth={<p>Trend: stabil</p>}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Trend: stabil")).toBeTruthy();
    unmount();
    render(
      <MemoryRouter>
        <PlantOverview card={measured} access={ACCESS} onTreat={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Wachstum: unbekannt")).toBeTruthy();
  });
});

describe("US-QS-23 · SG-PHOTO-01 the photo at the top of the plant page is a small 4:3 box", () => {
  const overview = (card: SpecimenCard) =>
    render(
      <MemoryRouter>
        <PlantOverview card={card} access={ACCESS} onTreat={vi.fn()} />
      </MemoryRouter>,
    );
  const shape = (element: Element | null | undefined) => {
    expect(element?.className).toContain("aspect-[4/3]");
    expect(element?.className).toContain("w-20");
    expect(element?.className).not.toContain("size-20");
  };

  it("US-QS-23 · SG-PHOTO-01 the placeholder of a plant without a photo is 80 px wide and 4:3", () => {
    overview(CARD);
    shape(screen.getByText("Noch kein Foto").parentElement);
  });

  it("US-QS-23 · SG-PHOTO-01 the photo has the same box as its placeholder", async () => {
    URL.createObjectURL = vi.fn(() => "blob:plant");
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => new Response(new Uint8Array([1]), { status: 200 })),
    );
    overview({
      ...CARD,
      photo: { url: "/specimens/e1/measurements/m1/photo", date: "2026-09-28" },
    });
    shape(await screen.findByRole("button", { name: "Foto von Birkenfeige groß öffnen" }));
    vi.unstubAllGlobals();
  });

  it("US-QS-32 · SG-TYPE-06 the fact Art of a species without a German name stands in italics", () => {
    const view = render(
      <MemoryRouter>
        <PlantOverview
          card={{ ...CARD, speciesLatinName: "Ficus benjamina" }}
          access={ACCESS}
          onTreat={vi.fn()}
        />
      </MemoryRouter>,
    );
    const fact = within(view.container).getByText("Ficus benjamina");
    expect(fact.tagName).toBe("I");
  });
});

describe("US-ACH-05 the growth since the first reading stands directly under 'Letzte Messung' (#3335)", () => {
  const since = <p>3 cm gewachsen seit 01.08.2026</p>;
  const host = (el: Element | null) => el?.className === "empty:hidden";
  const show = (card: SpecimenCard) =>
    render(
      <MemoryRouter>
        <PlantOverview card={card} access={ACCESS} since={since} onTreat={vi.fn()} />
      </MemoryRouter>,
    );

  it("US-ACH-05 with a reading the line follows the measurement and stands before the place of 'Zuletzt gegossen'", () => {
    show({
      ...CARD,
      lastMeasurement: { value: 23, date: "2026-11-13", quality: "healthy", note: null },
    });
    const line = screen.getByText("3 cm gewachsen seit 01.08.2026");
    expect(line.previousElementSibling?.textContent).toContain("13.11.2026");
    expect(host(line.nextElementSibling)).toBe(true);
  });

  it("US-ACH-05 · P-08 without a reading no growth line stands", () => {
    show(CARD);
    expect(screen.queryByText("3 cm gewachsen seit 01.08.2026")).toBeNull();
  });
});
