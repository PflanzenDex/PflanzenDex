// @vitest-environment jsdom
import { cleanup, render as plainRender, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import type { ReactElement } from "react";
import type { Need } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NeedsView } from "./needs-view";

afterEach(cleanup);

const render = (ui: ReactElement) => plainRender(<MemoryRouter>{ui}</MemoryRouter>);
const noop = () => undefined;

const need = (over: Partial<Need> & Pick<Need, "id">): Need => ({
  kind: "supply_low",
  title: `${over.id} nachkaufen`,
  cause: "wird knapp",
  reason: `${over.id} wird knapp.`,
  source: "Vorrat unter Geräte",
  nextAction: "Kaufe Nachschub und stelle den Vorrat danach wieder auf „Vorhanden“.",
  target: { kind: "device", id: over.id },
  ...over,
});

describe("US-EQU-07 what is missing", () => {
  it("US-EQU-07 · US-QS-15 · issue 2535 the needs are the plain content of the layer: every need is on the list, with no page fit and no page bar", () => {
    render(
      <NeedsView needs={[need({ id: "a" }), need({ id: "b" }), need({ id: "c" })]} fill={noop} />,
    );
    const list = screen.getByRole("grid", { name: "Was fehlt" });
    expect(within(list).getAllByRole("row")).toHaveLength(3);
    expect(list.hasAttribute("data-page-fit")).toBe(false);
    expect(list.hasAttribute("data-scroll-region")).toBe(false);
    expect(screen.queryByRole("button", { name: /^(Weiter|Zurück)$/ })).toBeNull();
  });

  it("US-EQU-07 says so when nothing is missing", () => {
    render(<NeedsView needs={[]} fill={noop} />);
    expect(screen.getByText(/fehlt nichts/)).toBeTruthy();
  });

  it("US-QS-32 · P-08 · issue 1911 a keeper without a device reads that the need is unknown, never that nothing is missing, and gets the step", async () => {
    const fill = vi.fn();
    render(<NeedsView needs={[]} unknown="device" fill={fill} />);
    expect(
      screen.getByText("Der Bedarf ist unbekannt, solange keine Geräte erfasst sind."),
    ).toBeTruthy();
    expect(screen.queryByText(/fehlt nichts/)).toBeNull();
    const action = screen.getByRole("button", { name: "Gerät erfassen" });
    await userEvent.click(action);
    // The form opens without a kind: only the keeper knows what the first device is.
    expect(fill).toHaveBeenCalledWith(
      { type: "", name: "", productId: null, priceEur: null },
      action,
    );
  });

  it("US-QS-32 with a device recorded and no need the block says that nothing is missing and offers no step", () => {
    render(<NeedsView needs={[]} unknown={null} fill={noop} />);
    expect(screen.getByText(/fehlt nichts/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gerät erfassen" })).toBeNull();
  });

  it("US-QS-32 · P-08 · issue 1911 with devices but no lamp the need is unknown, and the step is the form of a lamp", async () => {
    const fill = vi.fn();
    render(<NeedsView needs={[]} unknown="lamp" fill={fill} />);
    expect(
      screen.getByText("Der Bedarf ist unbekannt, solange keine Lampe erfasst ist."),
    ).toBeTruthy();
    expect(screen.queryByText(/fehlt nichts/)).toBeNull();
    const action = screen.getByRole("button", { name: "Lampe erfassen" });
    await userEvent.click(action);
    expect(fill).toHaveBeenCalledWith(
      { type: "Lamp", name: "", productId: null, priceEur: null },
      action,
    );
  });

  it("US-QS-32 · P-08 · issue 1911 with devices but no light zone the need is unknown, and the step leads to the light zones", () => {
    render(<NeedsView needs={[]} unknown="zone" fill={noop} />);
    expect(
      screen.getByText("Der Bedarf ist unbekannt, solange keine Lichtzone angelegt ist."),
    ).toBeTruthy();
    expect(screen.queryByText(/fehlt nichts/)).toBeNull();
    expect(screen.getByRole("link", { name: "Lichtzone anlegen" }).getAttribute("href")).toBe(
      "/collection?view=plants&manage=locations",
    );
  });
});

describe("US-QS-32 F-0153 needs are flat rows titled by the step, opening where it is done", () => {
  it("US-QS-32 F-0153 each need is one row: the step as its title, the cause as the one meta line, no source", () => {
    render(
      <NeedsView
        needs={[need({ id: "supply:1", title: "Aroid-Mix nachkaufen", cause: "wird knapp" })]}
        fill={noop}
      />,
    );
    const row = screen.getByText("Aroid-Mix nachkaufen").closest("li");
    expect(row?.textContent).toBe("Aroid-Mix nachkaufen wird knapp");
    expect(row?.textContent).not.toContain("Quelle");
    expect(row?.textContent).not.toContain("Kaufe Nachschub");
  });

  it("US-QS-32 F-0153 the sheet shows no second heading beside its own title, and the list keeps its name for assistive technology", () => {
    render(<NeedsView needs={[need({ id: "a" })]} fill={noop} />);
    expect(screen.queryByRole("heading", { name: "Was fehlt" })).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("grid", { name: "Was fehlt" })).toBeTruthy();
  });

  it("US-QS-32 F-0153 a consumable or a defective device is one link to the device's record, with a chevron", () => {
    render(
      <NeedsView
        needs={[
          need({
            id: "supply:soil",
            title: "Erde nachkaufen",
            target: { kind: "device", id: "soil" },
          }),
          need({
            id: "replace:lamp-7",
            kind: "no_replacement",
            title: "Stecklingslampe 15 W ersetzen",
            cause: "defekt",
            target: { kind: "device", id: "lamp-7" },
          }),
        ]}
        fill={noop}
      />,
    );
    const lamp = screen.getByRole("link", { name: /Stecklingslampe 15 W ersetzen/ });
    expect(lamp.getAttribute("href")).toBe("/collection/device/lamp-7");
    expect(lamp.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    const soil = screen.getByRole("link", { name: /Erde nachkaufen/ });
    expect(soil.getAttribute("href")).toBe("/collection/device/soil");
    expect(soil.querySelector("svg.lucide-chevron-right")).not.toBeNull();
  });

  it("US-QS-32 · SG-NAV-05 the link to the device is pushed above the page 'Bedarf', so Back from the device returns to it", async () => {
    function Where() {
      return <output data-testid="where">{useLocation().pathname}</output>;
    }
    function GoBack() {
      const navigate = useNavigate();
      return <button onClick={() => void navigate(-1)}>Zurück</button>;
    }
    const user = userEvent.setup();
    plainRender(
      <MemoryRouter initialEntries={["/collection", "/collection/needs"]} initialIndex={1}>
        <NeedsView
          needs={[
            need({
              id: "replace:lamp-7",
              kind: "no_replacement",
              title: "Stecklingslampe 15 W ersetzen",
              cause: "defekt",
              target: { kind: "device", id: "lamp-7" },
            }),
          ]}
          fill={noop}
        />
        <GoBack />
        <Where />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("link", { name: /Stecklingslampe 15 W ersetzen/ }));
    expect(screen.getByTestId("where").textContent).toBe("/collection/device/lamp-7");
    await user.click(screen.getByRole("button", { name: "Zurück" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection/needs");
  });

  it("US-QS-32 F-0153 a zone without a lamp is one row whose whole target opens the form Neues Gerät with Lampe and the zone filled in", async () => {
    const fill = vi.fn();
    render(
      <NeedsView
        needs={[
          need({
            id: "zone:zone-3",
            kind: "zone_without_lamp",
            title: "Lampe für Zone 3 erfassen",
            cause: "14 Pflanzen und 6 Wünsche ohne aktive Lampe",
            target: { kind: "zone", zoneId: "zone-3" },
          }),
        ]}
        fill={fill}
      />,
    );
    const row = screen.getByRole("button", { name: /Lampe für Zone 3 erfassen/ });
    expect(row.getAttribute("aria-haspopup")).toBe("dialog");
    expect(row.textContent).toBe(
      "Lampe für Zone 3 erfassen 14 Pflanzen und 6 Wünsche ohne aktive Lampe",
    );
    expect(row.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    await userEvent.click(row);
    expect(fill).toHaveBeenCalledWith(
      { type: "Lamp", name: "", productId: null, priceEur: null, lightZoneId: "zone-3" },
      row,
    );
  });

  it("US-QS-32 F-0153 every row of the list is a target: a link or a button, each with a chevron", () => {
    render(
      <NeedsView
        needs={[
          need({ id: "supply:soil" }),
          need({ id: "zone:z3", target: { kind: "zone", zoneId: "z3" } }),
        ]}
        fill={noop}
      />,
    );
    const list = screen.getByRole("grid", { name: "Was fehlt" });
    for (const row of within(list).getAllByRole("row")) {
      expect(
        within(row).queryAllByRole("link").length + within(row).queryAllByRole("button").length,
      ).toBe(1);
      expect(row.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    }
  });

  it("US-QS-32 the needs form one flat group of rows, not a box per need", () => {
    render(<NeedsView needs={[need({ id: "a" }), need({ id: "b" })]} fill={noop} />);
    const list = screen.getByRole("grid", { name: "Was fehlt" });
    const rows = within(list).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(list.className).toContain("[&>li:first-child]:rounded-t-card");
    for (const row of rows) expect(row.className).not.toContain("rounded-lg");
  });

  it("US-QS-32 · issue 2535 · F-0144 the list of the needs is as high as its rows (no size containment), and the section never shrinks below its content, so the rows never lie under the recommendations at 200 % text (issues 2272, 2535)", () => {
    render(<NeedsView needs={[need({ id: "a" }), need({ id: "b" })]} fill={noop} />);
    const list = screen.getByRole("grid", { name: "Was fehlt" });
    // Size containment would make the list 0 px high in the layer: its rows would run over what stands below the list.
    expect(list.className).not.toContain("contain:size");
    // A row never shrinks below its content, so a squeezed list cannot collapse it to its borders (issue 2272). The list
    // gives each of its rows that rule (issue 2315), so the list needs no rule of its own.
    for (const row of within(list).getAllByRole("row"))
      expect(row.classList.contains("shrink-0")).toBe(true);
    const section = list.closest("section") as HTMLElement;
    const classes = section.className.split(" ");
    // No part of the sheet shrinks or grows to fill it: the layer scrolls as a whole (F-0144).
    for (const rule of ["min-h-0", "flex-1", "overflow-auto", "overflow-y-auto"])
      expect(classes).not.toContain(rule);
  });
});
