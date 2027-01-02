import type { ReactElement, ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { LAMP_TYPE } from "../../../../labels";
import { EquipmentPage } from "../../../equipment-page";

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

/** One stored record as the API returns it (US-QS-32); a consumable has no state. */
export type Row = Record<string, unknown> & { id: string; type: string; name: string };

export const row = (extra: Partial<Row> = {}): Row => ({
  id: "e1",
  type: "Lamp",
  name: "Zone 3",
  status: "active",
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  lightZoneId: null,
  inOperationSince: null,
  checkIntervalDays: null,
  lastCheckedOn: null,
  lifetimeValue: null,
  lifetimeSource: null,
  supply: null,
  agentLink: null,
  assignedSpecimenId: null,
  assignedLocationId: null,
  diameterCm: null,
  heightCm: null,
  material: null,
  drainage: null,
  ...extra,
});

/** One device of each kind; the two consumables have no state (DM-EQU-01). Substrate is no device (US-SUB-01). */
export const EVERY_KIND: readonly Row[] = [
  row({ id: "k-lamp", type: "Lamp", name: "Stecklingslampe", lightZoneId: "z2", priceEur: 59 }),
  row({ id: "k-timer", type: "Timer", name: "Zeitschaltuhr" }),
  row({ id: "k-sensor", type: "Sensor", name: "Feuchtesensor" }),
  row({ id: "k-vent", type: "Ventilation", name: "Ventilator" }),
  row({ id: "k-pump", type: "Pump", name: "Pumpe" }),
  row({ id: "k-pot", type: "Pot", name: "Blauer Topf", diameterCm: 12.5, drainage: true }),
  row({ id: "k-fertilizer", type: "Fertilizer", name: "Flüssigdünger", status: null }),
  row({ id: "k-agent", type: "Plant agent", name: "Neemöl", status: null }),
  row({ id: "k-other", type: "Other", name: "Gießkanne" }),
];

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

export type Sent = { method: string; path: string; body: Record<string, unknown> | null };

type ServerOptions = {
  refuseDelete?: { status: number; code: string };
  /** The equipment wishes of the account; an empty account has none. */
  wishes?: unknown;
  /** Why an empty need is unknown, as the API reports it; by default only the account without a device has a reason. */
  missingBasis?: "device" | "zone" | "lamp" | null;
};

const zoneLamp = (r: Row) => ({ id: r.id, name: r.name, status: r.status });

/** The zone and lamp views of the stored rows: one zone "Zone 2" (z2); lamps without a zone are unassigned. */
function lightViews(rows: readonly Row[], path: string) {
  const lamps = rows.filter((r) => r.type === LAMP_TYPE);
  const inZone = lamps.filter((r) => r.lightZoneId === "z2");
  if (path === "/equipment/zones")
    return {
      zones: [
        { zoneId: "z2", name: "Zone 2", specimens: 3, lamps: inZone.map(zoneLamp), note: null },
      ],
      unassigned: lamps.filter((r) => r.lightZoneId === null).map(zoneLamp),
    };
  return {
    limit: null,
    lamps: inZone.map((r) => ({
      ...zoneLamp(r),
      zone: { id: "z2", name: "Zone 2", luxCeiling: 15000 },
      powerW: null,
      manufacturerLux: null,
      last: null,
      measurements: [],
      effective: { lux: 15000, basis: "zone" },
      check: null,
    })),
  };
}

/** The read routes of the page: the list and its overviews, derived from the stored rows. */
function readRoutes(rows: readonly Row[], path: string, options: ServerOptions): unknown {
  if (path === "/equipment/zones" || path === "/equipment/lamps") return lightViews(rows, path);
  const fixed: Record<string, unknown> = {
    "/equipment/sensors": { sensors: [], specimens: [], locations: [] },
    "/equipment/needs": {
      needs: [],
      missingBasis:
        options.missingBasis !== undefined
          ? options.missingBasis
          : rows.length === 0
            ? "device"
            : null,
    },
    "/equipment/recommendations": { recommendations: [] },
    "/equipment/wishes": options.wishes ?? { open: [], bought: [], discarded: [] },
    "/equipment/sharing": { shared: [] },
    "/equipment/substrate": { components: [], stock: [] },
    "/equipment": { equipment: rows },
  };
  return fixed[path];
}

/** A PUT replaces the optional fields of a row and keeps its type; a body without a state keeps the state. */
function replaced(rows: readonly Row[], id: string, body: Record<string, unknown>): Row {
  const old = rows.find((r) => r.id === id);
  const cleared = { manufacturer: null, model: null, productId: null, priceEur: null };
  const next = { ...old, ...cleared, boughtAt: null, note: null, ...body } as Row;
  if (body.status === undefined) next.status = old?.status ?? null;
  return next;
}

/**
 * A stateful fake of the equipment API (US-QS-32): the list, the lamps per zone ("Zone 2") and the light derive from the
 * stored rows, a PUT replaces the optional fields of a row and keeps its type, a DELETE removes it. `refuseDelete`
 * answers every DELETE with that refusal instead.
 */
export function changeServer(initial: readonly Row[], options: ServerOptions = {}) {
  let rows = initial.map((r) => ({ ...r }));
  const sent: Sent[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    const method = init?.method ?? "GET";
    const id = path.startsWith("/equipment/") ? path.slice("/equipment/".length) : "";
    if (method === "PUT") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sent.push({ method, path, body });
      const next = replaced(rows, id, body);
      rows = rows.map((r) => (r.id === id ? next : r));
      return json(200, next);
    }
    if (method === "DELETE") {
      sent.push({ method, path, body: null });
      if (options.refuseDelete) {
        const { status, code } = options.refuseDelete;
        return json(status, { error: { code, message: "raw server text" } });
      }
      rows = rows.filter((r) => r.id !== id);
      return json(200, { id });
    }
    const body = readRoutes(rows, path, options);
    return body === undefined ? json(404, {}) : json(200, body);
  });
  vi.stubGlobal("fetch", fetchFn);
  return { fetchFn, sent, rows: () => rows };
}

/** The address the router shows now, as a path with its query, for a test to read (`where()`). */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{`${pathname}${search}`}</output>;
}

/** The path and query of the address now (what the keeper would see in the bar). */
export const where = () => screen.getByTestId("where").textContent;

/**
 * Renders the equipment page in the shell of the app (announcer, layers in the address); `url` is the address it
 * starts at, or the entries of the history (the last one is the current one) when a test goes back. `extra` stands in
 * the router too, for the parts of the app a test needs (the focus handling of the routes).
 */
export function showEquipment(
  url: string | readonly string[],
  extra?: ReactNode,
): ReturnType<typeof render> {
  const entries = typeof url === "string" ? [url] : [...url];
  const page: ReactElement = <EquipmentPage api="http://api" token={async () => "tok"} />;
  return render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <Where />
        {extra}
        <LayerHost>{page}</LayerHost>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
}

/** What the shared live region says (DS-69). */
export const said = () =>
  document.querySelector(".sr-only[aria-live=polite]")?.textContent?.trim() ?? "";
