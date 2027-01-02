// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Candidate, ZoneStock } from "@pflanzendex/core";
import { ZoneRow } from "./zone-row";

afterEach(cleanup);

const ZONES: readonly ZoneStock[] = [
  { zoneId: "z2", name: "Lampe 2", count: 3 },
  { zoneId: "z3", name: "Lampe 3", count: 1 },
  { zoneId: "z4", name: "Fensterbank Süd", count: 0 },
];

const wish = (over: Partial<Candidate> = {}): Candidate => ({
  id: "w1",
  name: "Ficus lyrata",
  german: "Geigenfeige",
  title: "Geigenfeige (Ficus lyrata)",
  stock: 1,
  zoneText: "Zone 3 · 1 Pflanze",
  zone: { id: "z3", name: "Lampe 3" },
  difficulty: 2,
  reasoning: null,
  image: null,
  priority: { kind: "thinnest", text: "Hier steht schon 1 Pflanze." },
  ...over,
});

const UNKNOWN = wish({
  zone: null,
  stock: null,
  zoneText: "Ziel-Zone unbekannt",
  priority: { kind: "zone_unknown", text: "Ziel-Lichtzone unbekannt." },
});
const OUTSIDE = wish({
  zone: null,
  stock: null,
  zoneText: "Ziel-Zone liegt außerhalb der Zonen 2 bis 4",
  priority: { kind: "zone_outside", text: "Die Ziel-Lichtzone gehört nicht zu 2 bis 4." },
});

/** The row in the list of facts it lives in (an `li` of a `ul`). */
const row = (props: Partial<Parameters<typeof ZoneRow>[0]> = {}) => {
  const onPick = vi.fn(async () => true);
  const view = render(
    <ul>
      <ZoneRow c={wish()} zones={ZONES} busy={false} onPick={onPick} {...props} />
    </ul>,
  );
  return { onPick, ...view };
};
const select = () => screen.getByRole("combobox", { name: "Ziel-Lichtzone" }) as HTMLSelectElement;
const labelsOf = () =>
  within(select())
    .getAllByRole("option")
    .map((o) => o.textContent);

describe("US-WUN-01 · US-QS-32 the zone row of the wish page changes the target zone", () => {
  it("US-WUN-01 the row is one list item with a select named 'Ziel-Lichtzone' that shows the zone of the wish", () => {
    row();
    expect(select().closest("li")).not.toBeNull();
    expect(select().value).toBe("z3");
    expect(select().selectedOptions[0]?.textContent).toBe("Zone 3 — 1 Pflanze");
  });

  it("US-WUN-01 P-08 the select offers 'unbekannt' first and then the zones 2 to 4 with their stock, named as everywhere (US-QS-24)", () => {
    row();
    expect(labelsOf()).toEqual([
      "unbekannt",
      "Zone 2 — 3 Pflanzen",
      "Zone 3 — 1 Pflanze",
      "Fensterbank Süd — 0 Pflanzen",
    ]);
  });

  it("US-WUN-01 P-08 a wish without a zone shows 'unbekannt' as its value, not a guess", () => {
    row({ c: UNKNOWN });
    expect(select().value).toBe("");
    expect(select().selectedOptions[0]?.textContent).toBe("unbekannt");
    expect(labelsOf()).not.toContain("Außerhalb der Zonen 2 bis 4");
  });

  it("US-WUN-01 P-10 a wish whose zone is no zone 2 to 4 says so as its value; it is no choice to pick again", () => {
    row({ c: OUTSIDE });
    expect(select().selectedOptions[0]?.textContent).toBe("Außerhalb der Zonen 2 bis 4");
    const outside = within(select()).getByRole("option", { name: "Außerhalb der Zonen 2 bis 4" });
    expect((outside as HTMLOptionElement).disabled).toBe(true);
  });

  it("US-WUN-01 a picked zone goes to the page with the wish and the id of the zone", async () => {
    const { onPick } = row();
    await userEvent.selectOptions(select(), "z2");
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }), "z2");
  });

  it("US-WUN-01 P-03 'unbekannt' is asked for as null: the zone is cleared on purpose", async () => {
    const { onPick } = row();
    await userEvent.selectOptions(select(), "");
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }), null);
  });

  it("US-WUN-01 the pick shows at once and stays while the write runs (the stock follows with the reload)", async () => {
    let finish: (ok: boolean) => void = () => undefined;
    const pending = new Promise<boolean>((resolve) => (finish = resolve));
    row({ onPick: vi.fn(() => pending) });
    await userEvent.selectOptions(select(), "z2");
    expect(select().value).toBe("z2");
    finish(true);
    await waitFor(() => expect(select().value).toBe("z2"));
  });

  it("US-WUN-01 P-10 a refused write puts the select back to the stored zone", async () => {
    row({ onPick: vi.fn(async () => false) });
    await userEvent.selectOptions(select(), "z2");
    await waitFor(() => expect(select().value).toBe("z3"));
  });

  it("US-WUN-01 once the reload brings the new zone, the row shows the stored one again", async () => {
    function Page() {
      const [c, setC] = useState(wish());
      return (
        <ul>
          <ZoneRow
            c={c}
            zones={ZONES}
            busy={false}
            onPick={async (_wish, id) => {
              setC(wish({ zone: { id: id ?? "", name: "Lampe 2" } }));
              return true;
            }}
          />
        </ul>
      );
    }
    render(<Page />);
    await userEvent.selectOptions(select(), "z2");
    await waitFor(() => expect(select().value).toBe("z2"));
  });

  it("US-WUN-01 US-QS-08 the select is on the keyboard path, with a 44 px target and a visible focus ring", async () => {
    row();
    await userEvent.tab();
    expect(document.activeElement).toBe(select());
    expect(select().className).toContain("min-h-[44px]");
    expect(select().className).toContain("focus-visible:ring-2");
  });

  it("US-WUN-01 US-QS-12 the label and the select wrap onto two lines instead of overflowing a narrow row", () => {
    row();
    expect(select().closest("label")?.className).toContain("flex-wrap");
  });

  it("US-WUN-01 US-QS-32 while a write of the page runs a pick is ignored and the select looks as before", async () => {
    const { onPick } = row({ busy: true });
    expect(select().getAttribute("aria-disabled")).toBeNull();
    expect(select().getAttribute("aria-busy")).toBeNull();
    expect(select().disabled).toBe(false);
    await userEvent.selectOptions(select(), "z2");
    expect(onPick).not.toHaveBeenCalled();
    expect(select().value).toBe("z3");
  });
});
