// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LampLight, LampLightView, ZoneEquipmentView } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Context, type Api } from "@/shared/platform/announcer/context";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { ZonesView } from "./zones-view";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const view: ZoneEquipmentView = {
  zones: [
    {
      zoneId: "z2",
      name: "Zone 2",
      specimens: 3,
      note: null,
      lamps: [{ id: "l1", name: "Growbox", status: "active" }],
    },
  ],
  unassigned: [],
};
const actions = () => ({
  busy: false,
  onZone: vi.fn(async () => true),
  onStatus: vi.fn(async () => true),
});
const lightActions = () => ({
  busy: false,
  onMeasure: vi.fn(async () => true),
  onData: vi.fn(),
  onLimit: vi.fn(),
});
const lampLight = (extra: Partial<LampLight> = {}): LampLight => ({
  id: "l1",
  name: "Growbox",
  status: "active",
  zone: { id: "z2", name: "Zone 2", luxCeiling: 110000 },
  powerW: 100,
  manufacturerLux: 60000,
  last: null,
  measurements: [],
  effective: { lux: 110000, basis: "zone" },
  check: null,
  ...extra,
});
const NO_LIGHT: LampLightView = { limit: null, lamps: [] };
const lightView: LampLightView = { limit: null, lamps: [lampLight()] };

/** The sheet as the layer renders it: the zones with their lamps, and the light values and the limit joined in. */
function Sheet(props: {
  view?: ZoneEquipmentView;
  light?: LampLightView;
  actions?: ReturnType<typeof actions>;
  lightActions?: ReturnType<typeof lightActions>;
  fill?: () => void;
}) {
  return (
    <ZonesView
      view={props.view ?? view}
      light={props.light ?? lightView}
      actions={props.actions ?? actions()}
      lightActions={props.lightActions ?? lightActions()}
      fill={props.fill ?? vi.fn()}
    />
  );
}

describe("US-QS-32 · issue 1939 · F-0151 the sheet is one list: a visible section per zone, 24 px apart", () => {
  const twoZones: ZoneEquipmentView = {
    zones: [...view.zones, { zoneId: "z3", name: "Zone 3", specimens: 14, note: null, lamps: [] }],
    unassigned: [],
  };

  it("US-QS-32 · SG-HEAD-03 · F-0151 every zone is a section with a visible heading of 16 px semibold, not one for assistive technology only", () => {
    render(<Sheet view={twoZones} />);
    for (const name of [/^Zone 2/, /^Zone 3/]) {
      const heading = screen.getByRole("heading", { level: 2, name });
      const classes = heading.className.split(" ");
      expect(classes).toEqual(expect.arrayContaining(["text-base", "font-semibold"]));
      expect(classes).not.toContain("sr-only");
    }
  });

  it("US-QS-32 · SG-SHAPE-07 · F-0151 the sections stand 24 px apart", () => {
    const { container } = render(<Sheet view={twoZones} />);
    const sections = container.querySelectorAll("section");
    expect(sections.length).toBeGreaterThanOrEqual(2);
    expect((sections[0]?.parentElement as HTMLElement).className.split(" ")).toContain("gap-6");
  });

  it("US-QS-32 · SG-LIST-08 · F-0151 the count of lamps and plants stands in the header of its zone, in parts that break only between them", () => {
    setViewportWidth(360);
    render(<Sheet />);
    const heading = screen.getByRole("heading", { level: 2, name: /^Zone 2/ });
    const parts = Array.from(heading.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual(["1 Lampe ·", "3 Pflanzen"]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
  });

  it("US-QS-32 · SG-STATE-06 · P-08 a zone with an unknown plant count reads it as the second part", () => {
    const unknown: ZoneEquipmentView = {
      ...view,
      zones: [{ ...(view.zones[0] as (typeof view.zones)[number]), specimens: null }],
    };
    render(<Sheet view={unknown} />);
    const heading = screen.getByRole("heading", { level: 2, name: /^Zone 2/ });
    const parts = Array.from(heading.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual(["1 Lampe ·", "Pflanzenzahl unbekannt"]);
  });
});

describe("US-QS-32 · issue 1939 · F-0151 each lamp stands once, under the zone it lights", () => {
  it("US-QS-32 · F-0151 a lamp shows once, as one row that opens, not again in a second list with other controls", () => {
    render(<Sheet />);
    expect(screen.getAllByText("Growbox")).toHaveLength(1);
    const zone = screen.getByRole("region", { name: /^Zone 2/ });
    expect(zone.querySelectorAll("li > details")).toHaveLength(1);
    expect(screen.getAllByLabelText("Zustand")).toHaveLength(1);
    expect(screen.getAllByLabelText("Lichtzone")).toHaveLength(1);
  });

  it("US-QS-32 · F-0152 · F-0148 the row names the lamp and its power; the zone is the section, not a second text in the row", () => {
    render(<Sheet />);
    const summary = screen.getByText("Growbox").closest("summary") as HTMLElement;
    expect(plain(summary.textContent)).toBe("Growbox100 W");
    expect(summary.textContent).not.toContain("Zone");
  });

  it("US-QS-32 · SG-STATE-06 · P-08 a lamp without a known power says 'Leistung unbekannt' in its row", () => {
    render(<Sheet light={{ limit: null, lamps: [lampLight({ powerW: null })] }} />);
    const summary = screen.getByText("Growbox").closest("summary") as HTMLElement;
    expect(summary.textContent).toContain("Leistung unbekannt");
  });

  it("US-QS-32 · Q14 · Q-105 · F-0152 an opened lamp shows each fact once: Herstellerangabe, Gemessen: unbekannt, Obergrenze der Zone", () => {
    render(<Sheet />);
    const row = screen.getByText("Growbox").closest("li") as HTMLElement;
    const text = plain(row.textContent);
    expect(within(row).getAllByText("Herstellerangabe")).toHaveLength(1);
    expect(text).toContain("Herstellerangabe60.000 lx");
    expect(text).toContain("Gemessenunbekannt");
    expect(text).toContain("Obergrenze der Zone110.000 lx");
    expect(text).not.toContain("Es gilt");
    expect(text).not.toContain("nicht gemessen");
    expect(within(row).queryByText("Leistung")).toBeNull();
    // The power stands in the meta line once; the form of the manufacturer's data holds it as a field, not as a text.
    expect(text.match(/100 W/g)).toHaveLength(1);
  });

  it("US-QS-32 · F-0152 the last measurement shows with its date instead of 'unbekannt'", () => {
    const measured = lampLight({
      last: {
        id: "m1",
        equipmentId: "l1",
        measuredOn: "2026-10-01",
        lux: 6000,
        distanceCm: 30,
        method: "Luxmeter",
      },
      measurements: [],
    });
    // A date of up to 7 days back reads relative (SG-FMT-01), so the day of the run is fixed.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    render(<Sheet light={{ limit: null, lamps: [measured] }} />);
    const row = screen.getByText("Growbox").closest("li") as HTMLElement;
    expect(plain(row.textContent)).toContain(
      "Gemessen6.000 lx am 01.10.2026 (Abstand 30 cm, Luxmeter)",
    );
  });

  it("US-EQU-03 · issue 1939 a lamp whose zone is to check opens by itself and says so in an alert", () => {
    const checked = lampLight({
      check: {
        deviationPercent: 60,
        text: "Die letzte Messung weicht um 60 % ab.",
        nextAction: "Prüfe die Zone.",
      },
    });
    render(<Sheet light={{ limit: 20, lamps: [checked] }} />);
    const row = screen.getByText("Growbox").closest("details") as HTMLDetailsElement;
    expect(row.open).toBe(true);
    expect(within(row).getByRole("alert").textContent).toContain("Zone prüfen.");
  });

  it("US-QS-32 · issue 1939 the rows of a lamp keep their forms: measure, and change the manufacturer's data", () => {
    render(<Sheet />);
    expect(screen.getByRole("form", { name: "Messung für Growbox" })).toBeTruthy();
    expect(screen.getByText("Herstellerangabe ändern")).toBeTruthy();
    expect(screen.getByRole("form", { name: "Herstellerangabe für Growbox" })).toBeTruthy();
  });

  it("US-QS-32 · issue 1960 the state and the zone stack in one column below 480 px and sit side by side from 480 px", () => {
    render(<Sheet />);
    const pair = screen.getByLabelText("Lichtzone").closest("label")?.parentElement as HTMLElement;
    const classes = pair.className.split(" ");
    expect(classes).toEqual(
      expect.arrayContaining(["grid", "grid-cols-1", "min-[480px]:grid-cols-2"]),
    );
    expect(classes).not.toContain("grid-cols-2");
  });

  it("US-QS-32 · F-0151 a lamp that only the light view knows is not lost", () => {
    render(<Sheet light={{ limit: null, lamps: [lampLight({ id: "l7", name: "Neue Lampe" })] }} />);
    expect(screen.getAllByText("Neue Lampe")).toHaveLength(1);
  });

  it("US-QS-15 · SG-FEED-05 · P-08 a lamp without a light record keeps the place of its values: they read 'unbekannt'", () => {
    render(<Sheet light={NO_LIGHT} />);
    const row = screen.getByText("Growbox").closest("li") as HTMLElement;
    const text = plain(row.textContent);
    expect(text).toContain("Herstellerangabeunbekannt");
    expect(text).toContain("Gemessenunbekannt");
    expect(text).toContain("Obergrenze der Zoneunbekannt");
    // The line of the power keeps its place too: the fields do not move when the record comes.
    expect(row.querySelector("summary")?.textContent).toContain("Leistung unbekannt");
    expect(within(row).getByLabelText("Zustand")).toBeTruthy();
    expect(within(row).queryByRole("form")).toBeNull();
  });

  it("US-QS-15 · SG-FEED-05 · P-08 a lamp without a light record and without a zone names no ceiling of a zone", () => {
    const noZone: ZoneEquipmentView = {
      zones: [],
      unassigned: [{ id: "l5", name: "Lose Lampe", status: "active" }],
    };
    render(<Sheet view={noZone} light={NO_LIGHT} />);
    const text = plain(screen.getByText("Lose Lampe").closest("li")?.textContent ?? "");
    expect(text).toContain("Gemessenunbekannt");
    expect(text).not.toContain("Obergrenze der Zone");
  });

  it("US-QS-15 · US-EQU-03 an opened lamp shows its values first, then the fields, then the history and the forms", () => {
    const measured = (id: string, measuredOn: string) => ({
      id,
      equipmentId: "l1",
      measuredOn,
      lux: 6000,
      distanceCm: null,
      method: null,
    });
    const two = [measured("m2", "2026-10-02"), measured("m1", "2026-10-01")];
    render(
      <Sheet
        light={{ limit: null, lamps: [lampLight({ last: two[0] ?? null, measurements: two })] }}
      />,
    );
    const row = screen.getByText("Growbox").closest("li") as HTMLElement;
    const inOrder = [
      within(row).getByText("Herstellerangabe"),
      within(row).getByText("Gemessen"),
      within(row).getByText("Obergrenze der Zone"),
      within(row).getByLabelText("Zustand"),
      within(row).getByLabelText("Lichtzone"),
      within(row).getByText("Alle Messungen (2)"),
      within(row).getByRole("form", { name: "Messung für Growbox" }),
      within(row).getByRole("form", { name: "Herstellerangabe für Growbox" }),
    ];
    inOrder.slice(1).forEach((element, i) => {
      const before = inOrder[i] as HTMLElement;
      expect(before.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
  });
});

describe("US-QS-32 · SG-HEAD-05 · issue 1939 each section ends with a plain add row", () => {
  it("US-QS-32 · SG-HEAD-05 the last row of a zone with lamps is 'Lampe erfassen'; it opens the form with the kind and this zone set", async () => {
    const fill = vi.fn();
    render(<Sheet fill={fill} />);
    const section = screen.getByRole("region", { name: /^Zone 2/ });
    const rows = section.querySelectorAll(":scope > ul > li");
    expect(rows).toHaveLength(2);
    const add = within(rows[1] as HTMLElement).getByRole("button", { name: "Lampe erfassen" });
    await userEvent.setup().click(add);
    expect(fill).toHaveBeenCalledWith(
      { type: "Lamp", name: "", productId: null, priceEur: null, lightZoneId: "z2" },
      add,
    );
  });

  it("US-QS-32 · SG-TOUCH-01 the add row is at least 44 px high and has the chevron of a row that opens a form", () => {
    render(<Sheet />);
    const add = screen.getByRole("button", { name: "Lampe erfassen" });
    expect(add.className.split(" ")).toContain("min-h-11");
    expect(add.querySelector("svg")).not.toBeNull();
  });
});

describe("US-QS-32 · SG-FEED-01 · SG-FEED-03 a saved state shows its undo at the end of the row of 'Zustand'", () => {
  const undo = () => screen.getByRole("button", { name: /^Rückgängig/ });
  const noUndo = () => screen.queryByRole("button", { name: /^Rückgängig/ });
  const choose = (value: string) =>
    userEvent.setup().selectOptions(screen.getByLabelText("Zustand"), value);

  it("US-QS-15 · SG-SHAPE-09 a lamp row at rest reserves no line under its two selects", () => {
    render(<Sheet />);
    // The lamp is a closed disclosure; its controls are in the DOM.
    expect(noUndo()).toBeNull();
    expect(document.querySelector('[class*="min-h-[1lh]"]')).toBeNull();
  });

  it("US-QS-15 · SG-FEED-05 the undo belongs to the column of 'Zustand' and is not inside its label", async () => {
    render(<Sheet />);
    const select = screen.getByLabelText("Zustand");
    const label = document.querySelector(`label[for="${select.id}"]`) as HTMLLabelElement;
    expect(label.textContent).toBe("Zustand");
    expect(label.contains(select)).toBe(false);
    await choose("defective");
    const button = await screen.findByRole("button", { name: /^Rückgängig/ });
    expect(button.closest("label")).toBeNull();
    // The column is the same element for label, select and button, next to the column of "Lichtzone".
    const column = button.parentElement?.parentElement as HTMLElement;
    expect(column.contains(label)).toBe(true);
    expect(column.contains(select)).toBe(true);
    expect(column.contains(screen.getByLabelText("Lichtzone"))).toBe(false);
    expect(select.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("US-QS-15 · SG-FEED-03 a saved state shows only 'Rückgängig', no result text and no toast", async () => {
    const a = actions();
    const { container } = render(<Sheet actions={a} />);
    await choose("defective");
    await waitFor(() => expect(undo().textContent).toBe("Rückgängig"));
    expect(a.onStatus).toHaveBeenCalledWith(expect.objectContaining({ id: "l1" }), "defective");
    expect(container.textContent).not.toContain("Zustand: ");
    expect(document.querySelector('[aria-live="polite"] [role="status"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Meldung schließen" })).toBeNull();
  });

  it("US-QS-32 · SG-FEED-03 the undo sends the state from before again and takes the button away", async () => {
    const a = actions();
    render(<Sheet actions={a} />);
    await choose("defective");
    await userEvent.setup().click(await screen.findByRole("button", { name: /^Rückgängig/ }));
    await waitFor(() => expect(a.onStatus).toHaveBeenCalledTimes(2));
    expect(a.onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ id: "l1" }), "active");
    await waitFor(() => expect(noUndo()).toBeNull());
  });

  it("US-QS-32 · P-10 a refused write offers no undo: the refusal shows in the layer, not as a result", async () => {
    const a = { ...actions(), onStatus: vi.fn(async () => false) };
    render(<Sheet actions={a} />);
    await choose("defective");
    await waitFor(() => expect(a.onStatus).toHaveBeenCalled());
    expect(noUndo()).toBeNull();
  });

  it("US-QS-32 · SG-FEED-04 the result and the undo are announced once through the shared live region", async () => {
    const announce = vi.fn();
    const api: Api = { announce, buffer: vi.fn(), note: null };
    render(
      <Context.Provider value={api}>
        <Sheet />
      </Context.Provider>,
    );
    await choose("defective");
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith("Zustand von „Growbox“ ist jetzt „Defekt“."),
    );
    await userEvent.setup().click(undo());
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith("Zustand von „Growbox“ zurückgesetzt."),
    );
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it("US-QS-32 · SG-FEED-03 the undo is named by the lamp it is about (2.5.3)", async () => {
    render(<Sheet />);
    await choose("defective");
    expect(
      await screen.findByRole("button", { name: "Rückgängig: Zustand von „Growbox“" }),
    ).toBeTruthy();
  });
});

describe("US-QS-32 · issue 1939 an empty zone, a defective lamp and a lamp without a zone (Q-103, F-0151)", () => {
  const NOTE = {
    kind: "no_active_lamp" as const,
    text: "Die Lichtzone Zone 3 hat 14 Pflanzen, aber keine aktive Lampe.",
    nextAction: "Ordne eine aktive Lampe zu.",
  };
  const emptyZone: ZoneEquipmentView = {
    zones: [{ zoneId: "z3", name: "Zone 3", specimens: 14, note: NOTE, lamps: [] }],
    unassigned: [],
  };

  it("US-QS-32 · issue 1939 a zone without a lamp says so in one line and offers 'Lampe erfassen' with the kind and the zone set; no amber box", async () => {
    const fill = vi.fn();
    const { container } = render(<Sheet view={emptyZone} light={NO_LIGHT} fill={fill} />);
    expect(screen.getByText("Noch keine Lampe in dieser Zone.")).toBeTruthy();
    expect(container.textContent).not.toContain("Die Lichtzone Zone 3 hat 14 Pflanzen");
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container.querySelector(".bg-warning")).toBeNull();
    const add = screen.getByRole("button", { name: "Lampe erfassen" });
    await userEvent.click(add);
    expect(fill).toHaveBeenCalledWith(
      { type: "Lamp", name: "", productId: null, priceEur: null, lightZoneId: "z3" },
      add,
    );
  });

  it("US-QS-32 · issue 1939 a zone whose lamps are all defective keeps the amber note, said once", () => {
    const outOfOrder: ZoneEquipmentView = {
      zones: [
        {
          zoneId: "z3",
          name: "Zone 3",
          specimens: 14,
          note: NOTE,
          lamps: [{ id: "l9", name: "Defekte Lampe", status: "defective" }],
        },
      ],
      unassigned: [],
    };
    const { container } = render(<Sheet view={outOfOrder} light={NO_LIGHT} />);
    expect(screen.getByRole("heading", { level: 2, name: /^Zone 3/ })).toBeTruthy();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("keine aktive Lampe");
    expect(container.textContent?.match(/keine aktive Lampe/g)).toHaveLength(1);
  });

  it("US-QS-32 · issue 1988 a defective lamp carries the amber badge 'Defekt' beside its name, a working lamp none", () => {
    const mixed: ZoneEquipmentView = {
      zones: [
        {
          zoneId: "z2",
          name: "Zone 2",
          specimens: 3,
          note: null,
          lamps: [
            { id: "l1", name: "Defekte Lampe", status: "defective" },
            { id: "l2", name: "Gute Lampe", status: "active" },
          ],
        },
      ],
      unassigned: [],
    };
    const { container } = render(<Sheet view={mixed} light={NO_LIGHT} />);
    const rows = Array.from(container.querySelectorAll<HTMLElement>("li"));
    const badge = (row: HTMLElement | undefined) =>
      Array.from(row?.querySelectorAll("span") ?? []).filter(
        (s) => s.textContent === "Defekt" && s.className.includes("bg-warning"),
      );
    expect(badge(rows.find((r) => r.textContent?.includes("Defekte Lampe")))).toHaveLength(1);
    expect(badge(rows.find((r) => r.textContent?.includes("Gute Lampe")))).toHaveLength(0);
  });

  it("US-QS-32 · issue 1939 lamps without a light zone stand in their own section first, with the hint, and each one offers the zone to pick", () => {
    const loose: ZoneEquipmentView = {
      zones: view.zones,
      unassigned: [{ id: "l5", name: "Lose Lampe", status: "active" }],
    };
    render(<Sheet view={loose} light={NO_LIGHT} />);
    const section = screen.getByRole("region", { name: "Ohne Lichtzone" });
    expect(screen.getAllByRole("heading", { level: 2 })[0]?.textContent).toBe("Ohne Lichtzone");
    expect(within(section).getByText(/Diese Lampen haben noch keine Lichtzone/)).toBeTruthy();
    const row = within(section).getByText("Lose Lampe").closest("li") as HTMLElement;
    expect((within(row).getByLabelText("Lichtzone") as HTMLSelectElement).value).toBe("");
    expect(within(row).getByRole("option", { name: "Lichtzone fehlt" })).toBeTruthy();
  });
});

describe("US-EQU-03 · US-QS-32 · issue 1939 'Abweichungsgrenze' is the row of its own section 'Prüfung'", () => {
  it("US-QS-32 · F-0151 the section 'Prüfung' stands last and holds one row 'Abweichungsgrenze' with its value", () => {
    render(<Sheet />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.at(-1)).toBe("Prüfung");
    const section = screen.getByRole("region", { name: "Prüfung" });
    const row = within(section).getByText("Abweichungsgrenze").closest("summary") as HTMLElement;
    expect(plain(row.textContent)).toBe("Abweichungsgrenzenicht festgelegt");
  });

  it("US-EQU-03 · SG-STATE-06 a limit that is set shows its percent in the row", () => {
    render(<Sheet light={{ limit: 20, lamps: [lampLight()] }} />);
    const row = screen.getByText("Abweichungsgrenze").closest("summary") as HTMLElement;
    expect(plain(row.textContent)).toBe("Abweichungsgrenze20 %");
  });

  it("US-EQU-03 the row opens the form of the limit; sending it passes the percent on", async () => {
    const l = lightActions();
    render(<Sheet lightActions={l} />);
    const form = screen.getByRole("form", { name: "Abweichungsgrenze" });
    const user = userEvent.setup();
    await user.type(within(form).getByLabelText(/^Abweichungsgrenze \(optional\)/), "25");
    await user.click(within(form).getByRole("button", { name: "Grenze sichern" }));
    expect(l.onLimit).toHaveBeenCalledWith(25);
  });

  it("US-QS-32 · F-0151 without a lamp there is nothing to check: no section 'Prüfung'", () => {
    render(<Sheet view={{ zones: [], unassigned: [] }} light={NO_LIGHT} />);
    expect(screen.queryByRole("heading", { name: "Prüfung" })).toBeNull();
  });
});
