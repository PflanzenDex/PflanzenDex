// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import type { Lamp, LampLight, ZoneEquipmentView } from "@pflanzendex/core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZonesView } from "./zones-view";

afterEach(cleanup);

const lamp: Lamp = { id: "l1", name: "Growbox", status: "active" };
const zone = (zoneId: string, name: string, lamps: readonly Lamp[]) => ({
  zoneId,
  name,
  specimens: 1,
  note: null,
  lamps,
});
const START: ZoneEquipmentView = {
  zones: [zone("z2", "Zone 2", [lamp]), zone("z3", "Zone 3", [])],
  unassigned: [],
};
const light: LampLight = {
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
};

/** Writes that stay unresolved until `finish` answers the oldest one. */
function pending() {
  const open: (() => void)[] = [];
  const sent: string[] = [];
  return {
    sent,
    send: (what: string) => {
      sent.push(what);
      return new Promise<void>((resolve) => open.push(resolve));
    },
    finish: () => act(async () => open.shift()?.()),
  };
}

/** The lamp in the section of `zoneId`, as a reload shows it. */
const movedTo = (v: ZoneEquipmentView, target: Lamp, zoneId: string): ZoneEquipmentView => ({
  ...v,
  zones: v.zones.map((z) => ({ ...z, lamps: z.zoneId === zoneId ? [target] : [] })),
});

/**
 * The sheet as the page runs it: a write keeps the actions busy until it is answered, then the reload shows the new view.
 * A `refused` sheet answers a zone move with a refusal; `page.reload` shows data that changed elsewhere.
 */
function Sheet(props: {
  send: (what: string) => Promise<void>;
  refused?: boolean;
  page?: { reload?: (view: ZoneEquipmentView) => void };
}) {
  const [view, setView] = useState(START);
  const [busy, setBusy] = useState(false);
  if (props.page) props.page.reload = setView;
  const run = async (what: string, next: (v: ZoneEquipmentView) => ZoneEquipmentView) => {
    setBusy(true);
    await props.send(what);
    setBusy(false);
    setView(next);
  };
  return (
    <ZonesView
      view={view}
      light={{ limit: null, lamps: [light] }}
      actions={{
        busy,
        onStatus: async (target, status) => {
          await run(status, (v) => ({
            ...v,
            zones: v.zones.map((z) => ({
              ...z,
              lamps: z.lamps.map((l) => (l.id === target.id ? { ...l, status } : l)),
            })),
          }));
          return true;
        },
        onZone: async (target, zoneId) => {
          await run(zoneId, (v) => (props.refused ? v : movedTo(v, target, zoneId)));
          return !props.refused;
        },
      }}
      lightActions={{ busy, onMeasure: vi.fn(async () => true), onData: vi.fn(), onLimit: vi.fn() }}
      fill={vi.fn()}
    />
  );
}

async function tabTo(user: UserEvent, target: HTMLElement) {
  for (let i = 0; i < 30 && document.activeElement !== target; i++) await user.tab();
  expect(document.activeElement).toBe(target);
}

const state = () => screen.getByLabelText("Zustand") as HTMLSelectElement;
const zoneSelect = () => screen.getByLabelText("Lichtzone") as HTMLSelectElement;
const details = () => screen.getByText("Growbox").closest("details") as HTMLDetailsElement;
const undo = () => screen.getByRole("button", { name: /^Rückgängig/ });

async function openLamp(user: UserEvent) {
  await user.tab();
  await user.keyboard("{Enter}");
  details().open = true;
}

describe("US-QS-15 the keyboard focus stays on the controls of a lamp while they save and undo (issue 3130)", () => {
  it("US-QS-15 · F-0094 the state select keeps the focus, not disabled, while the write runs and after it", async () => {
    const write = pending();
    render(<Sheet send={write.send} />);
    const user = userEvent.setup();
    await openLamp(user);
    await tabTo(user, state());
    await user.selectOptions(state(), "defective");
    expect(document.activeElement).toBe(state());
    expect(state().disabled).toBe(false);
    expect(state().getAttribute("aria-disabled")).toBe("true");
    // A second choice while the write runs is ignored, the select keeps the value it has.
    await user.selectOptions(state(), "retired");
    expect(write.sent).toEqual(["defective"]);
    await write.finish();
    expect(document.activeElement).toBe(state());
    expect(state().value).toBe("defective");
    expect(state().getAttribute("aria-disabled")).toBeNull();
  });

  it("US-QS-15 Enter on 'Rückgängig' puts the focus on the state select, during the undo write and after it", async () => {
    const write = pending();
    render(<Sheet send={write.send} />);
    const user = userEvent.setup();
    await openLamp(user);
    await tabTo(user, state());
    await user.selectOptions(state(), "defective");
    await write.finish();
    await tabTo(user, undo());
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(state());
    expect(state().disabled).toBe(false);
    await write.finish();
    expect(write.sent).toEqual(["defective", "active"]);
    expect(document.activeElement).toBe(state());
    expect(state().value).toBe("active");
  });

  it("US-QS-15 the zone select keeps the focus while the write runs, and on the lamp's row in its new zone", async () => {
    const write = pending();
    render(<Sheet send={write.send} />);
    const user = userEvent.setup();
    await openLamp(user);
    await tabTo(user, zoneSelect());
    await user.selectOptions(zoneSelect(), "z3");
    expect(document.activeElement).toBe(zoneSelect());
    expect(zoneSelect().disabled).toBe(false);
    expect(zoneSelect().getAttribute("aria-disabled")).toBe("true");
    await user.selectOptions(zoneSelect(), "z2");
    expect(write.sent).toEqual(["z3"]);
    await write.finish();
    // The lamp stands in the other section now: its row is open and its zone select has the focus again.
    expect(zoneSelect().value).toBe("z3");
    expect(details().open).toBe(true);
    expect(document.activeElement).toBe(zoneSelect());
  });

  it("US-QS-15 a focus the keeper moved away during a zone write stays where it is", async () => {
    const write = pending();
    render(<Sheet send={write.send} />);
    const user = userEvent.setup();
    await openLamp(user);
    await tabTo(user, zoneSelect());
    await user.selectOptions(zoneSelect(), "z3");
    const add = screen.getAllByRole("button", { name: "Lampe erfassen" })[0] as HTMLElement;
    act(() => add.focus());
    await write.finish();
    expect(document.activeElement).toBe(add);
  });

  it("US-QS-15 a refused zone move is forgotten: a later move from elsewhere takes no focus", async () => {
    const write = pending();
    const page: { reload?: (view: ZoneEquipmentView) => void } = {};
    render(<Sheet send={write.send} page={page} refused />);
    const user = userEvent.setup();
    await openLamp(user);
    await tabTo(user, zoneSelect());
    await user.selectOptions(zoneSelect(), "z3");
    await write.finish();
    expect(zoneSelect().value).toBe("z2");
    act(() => zoneSelect().blur());
    // Later the lamp stands in zone 3 (moved on another device) and the page reloads.
    act(() => page.reload?.(movedTo(START, lamp, "z3")));
    expect(zoneSelect().value).toBe("z3");
    expect(details().open).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });
});
