// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ZoneEquipmentView } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Context, type Api } from "@/shared/platform/announcer/context";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { ZonesView } from "./zones-view";

afterEach(cleanup);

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
const actions = () => ({ busy: false, onZone: vi.fn(), onStatus: vi.fn(async () => true) });

describe("US-QS-32 · issue 1960 the lamp rows of a zone", () => {
  it("US-QS-32 · issue 1960 the state and the zone stack in one column below 480 px and sit side by side from 480 px", () => {
    const { container } = render(<ZonesView view={view} actions={actions()} fill={vi.fn()} />);
    const pair = container.querySelector("li > div") as HTMLElement;
    const classes = pair.className.split(" ");
    expect(classes).toEqual(
      expect.arrayContaining(["grid", "grid-cols-1", "min-[480px]:grid-cols-2"]),
    );
    expect(classes).not.toContain("grid-cols-2");
  });

  it("US-QS-32 · issue 1960 the lamp name keeps a few pixels of space from the zone row above it", () => {
    const { container } = render(<ZonesView view={view} actions={actions()} fill={vi.fn()} />);
    const body = container.querySelector("details > div") as HTMLElement;
    expect(body.className.split(" ")).toContain("pt-2");
  });
});

describe("US-QS-15 SG-TYPE-05 the line 'lamps · plants' of a zone breaks only between its parts (issue 2640)", () => {
  beforeEach(() => setViewportWidth(360));

  it("US-QS-15 at 360 px the lamps and the plants are one part each, and the text of the line is the same", () => {
    const { container } = render(<ZonesView view={view} actions={actions()} fill={vi.fn()} />);
    const summary = container.querySelector("details > summary") as HTMLElement;
    const parts = Array.from(summary.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual(["1 Lampe ·", "3 Pflanzen"]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
    expect(plain(parts[0]?.parentElement?.textContent)).toBe("1 Lampe · 3 Pflanzen");
  });

  it("US-QS-15 a zone with an unknown plant count reads it as the second part", () => {
    const unknown: ZoneEquipmentView = {
      ...view,
      zones: [{ ...(view.zones[0] as (typeof view.zones)[number]), specimens: null }],
    };
    const { container } = render(<ZonesView view={unknown} actions={actions()} fill={vi.fn()} />);
    const parts = Array.from(container.querySelectorAll<HTMLElement>("summary [data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual(["1 Lampe ·", "Pflanzenzahl unbekannt"]);
  });
});

describe("US-QS-32 · SG-FEED-01 · SG-FEED-03 the new state of a lamp shows at its row, with its undo", () => {
  /** The line under the two selects of the lamp row. */
  const line = () => document.querySelector("li > div:last-child") as HTMLElement;
  const choose = (value: string) =>
    userEvent.setup().selectOptions(screen.getByLabelText("Zustand"), value);

  it("US-QS-32 · F-0160 a lamp row reserves its result line at rest: one text line, empty, so nothing moves when the result comes", () => {
    render(<ZonesView view={view} actions={actions()} fill={vi.fn()} />);
    // The zone is a closed disclosure; its rows are in the DOM.
    expect(line().textContent).toBe("");
    expect(line().className.split(" ")).toContain("min-h-[1lh]");
  });

  it("US-QS-32 · SG-FEED-03 a saved state says 'Zustand: Defekt · Rückgängig' in the row, no toast shows it", async () => {
    const a = actions();
    render(<ZonesView view={view} actions={a} fill={vi.fn()} />);
    await choose("defective");
    await waitFor(() => expect(line().textContent).toBe("Zustand: Defekt · Rückgängig"));
    expect(a.onStatus).toHaveBeenCalledWith(expect.objectContaining({ id: "l1" }), "defective");
    expect(document.querySelector('[aria-live="polite"] [role="status"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Meldung schließen" })).toBeNull();
    expect(within(line()).getByRole("button", { name: /^Rückgängig/ })).toBeTruthy();
  });

  it("US-QS-32 · SG-FEED-03 the undo sends the state from before again and clears the line", async () => {
    const a = actions();
    render(<ZonesView view={view} actions={a} fill={vi.fn()} />);
    await choose("defective");
    await waitFor(() => expect(line().textContent).toContain("Zustand: Defekt"));
    await userEvent.setup().click(within(line()).getByRole("button", { name: /^Rückgängig/ }));
    await waitFor(() => expect(a.onStatus).toHaveBeenCalledTimes(2));
    expect(a.onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ id: "l1" }), "active");
    await waitFor(() => expect(line().textContent).toBe(""));
  });

  it("US-QS-32 · P-10 a refused write leaves the line empty: the refusal shows in the layer, not as a result", async () => {
    const a = { ...actions(), onStatus: vi.fn(async () => false) };
    render(<ZonesView view={view} actions={a} fill={vi.fn()} />);
    await choose("defective");
    await waitFor(() => expect(a.onStatus).toHaveBeenCalled());
    expect(line().textContent).toBe("");
  });

  it("US-QS-32 · SG-FEED-04 the result and the undo are announced once through the shared live region", async () => {
    const announce = vi.fn();
    const api: Api = { announce, buffer: vi.fn(), note: null };
    render(
      <Context.Provider value={api}>
        <ZonesView view={view} actions={actions()} fill={vi.fn()} />
      </Context.Provider>,
    );
    await choose("defective");
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith("Zustand von „Growbox“ ist jetzt „Defekt“."),
    );
    await userEvent.setup().click(within(line()).getByRole("button", { name: /^Rückgängig/ }));
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith("Zustand von „Growbox“ zurückgesetzt."),
    );
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it("US-QS-32 · SG-FEED-03 the undo is named by the lamp it is about (2.5.3)", async () => {
    render(<ZonesView view={view} actions={actions()} fill={vi.fn()} />);
    await choose("defective");
    expect(
      await within(line()).findByRole("button", { name: "Rückgängig: Zustand von „Growbox“" }),
    ).toBeTruthy();
  });
});

describe("US-QS-32 · issue 1939 an empty zone and a defective lamp (Q-103, F-0151)", () => {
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
    const { container } = render(<ZonesView view={emptyZone} actions={actions()} fill={fill} />);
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

  it("US-QS-32 · issue 1939 the section is labelled and a zone whose lamps are all defective keeps the amber note", () => {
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
    const { container } = render(
      <ZonesView view={outOfOrder} actions={actions()} fill={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: "Lampen je Lichtzone" })).toBeTruthy();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("keine aktive Lampe");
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
    const { container } = render(<ZonesView view={mixed} actions={actions()} fill={vi.fn()} />);
    const rows = Array.from(container.querySelectorAll("li"));
    const badge = (row: HTMLElement | undefined) =>
      Array.from(row?.querySelectorAll("span") ?? []).filter(
        (s) => s.textContent === "Defekt" && s.className.includes("bg-warning"),
      );
    expect(badge(rows.find((r) => r.textContent?.includes("Defekte Lampe")))).toHaveLength(1);
    expect(badge(rows.find((r) => r.textContent?.includes("Gute Lampe")))).toHaveLength(0);
  });
});
