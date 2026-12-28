// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/data";
import { DraftsSection } from "./drafts-section";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../ai.de.json";
import { DraftsSkeleton } from "./drafts-section.skeleton";
import { hasOwnBorder, isFilled, isPlain } from "@/shared/ui/button.roles";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const row = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  clientName: "Claude",
  type: "wish",
  content: { name: "Aloe vera" },
  source: "https://example.test/q",
  status: "open",
  createdAt: "2026-10-10T08:00:00.000Z",
  ...over,
});

function fakeServer(rows: Record<string, unknown>[]) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const method = init?.method ?? "GET";
      const path = new URL(String(url)).pathname;
      if (method === "GET") return response(200, { drafts: rows });
      calls.push(`${method} ${path}`);
      return response(200, {});
    }),
  );
  return calls;
}
/** The address of the router: the layer the last control opened (`?sheet=<id>`, US-QS-15). */
function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <DraftsSection api="http://api" token={token} />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-KI-09 inbox of AI drafts", () => {
  it("US-KI-09 FX-81 says what will come here and offers 'Auftrag anlegen', which opens the new-task layer", async () => {
    fakeServer([]);
    const user = userEvent.setup();
    show();
    const line = await screen.findByRole("heading", { level: 2, name: "Noch keine Entwürfe" });
    const box = line.parentElement as HTMLElement;
    expect(within(box).getByText("Hier erscheinen die Ergebnisse deiner Aufträge.")).toBeTruthy();
    expect(
      within(box)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Auftrag anlegen"]);
    await user.click(within(box).getByRole("button", { name: "Auftrag anlegen" }));
    expect(screen.getByTestId("address").textContent).toBe("?sheet=new-task");
  });

  it("US-KI-09 shows type, name, connection, source and the label 'not reviewed' (KI-R5)", async () => {
    fakeServer([row()]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Wunsch: Aloe vera");
    expect(list.textContent).toContain("KI-Entwurf von Claude, noch nicht geprüft");
    expect(list.textContent).toContain("https://example.test/q");
  });

  it("US-KI-14 names the measurement and the watering drafts of the client by their type", async () => {
    fakeServer([
      row({ id: "m1", type: "record_measurement", content: {} }),
      row({ id: "w1", type: "record_watering", content: {} }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Messung");
    expect(list.textContent).toContain("Gießen");
  });

  it("US-KI-14 names the plant and the day a watering draft logs, the calendar date not shifted", async () => {
    fakeServer([
      row({
        id: "w2",
        type: "record_watering",
        plantName: "Aloe vera – rot",
        content: { specimenIds: ["s1"], timeZone: "Europe/Berlin", date: "2026-01-01" },
      }),
    ]);
    show();
    const title = "Gießen: Aloe vera – rot, 01.01.2026";
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain(title);
    expect(screen.getByRole("button", { name: `${title} übernehmen` })).toBeTruthy();
  });

  it("US-KI-14 an open watering draft from before the date existed names the plant only (no day invented)", async () => {
    fakeServer([
      row({
        id: "w3",
        type: "record_watering",
        plantName: "Aloe vera – rot",
        content: { specimenIds: ["s1"], timeZone: "Europe/Berlin" },
      }),
    ]);
    show();
    expect(
      await screen.findByRole("button", { name: "Gießen: Aloe vera – rot übernehmen" }),
    ).toBeTruthy();
  });

  it.each([
    [["s1", "s2"], "Gießen: Aloe vera – rot und 1 weitere, 20.12.2026"],
    [["s1", "s2", "s3", "s2", "s1"], "Gießen: Aloe vera – rot und 2 weitere, 20.12.2026"],
    [["s1", "s1"], "Gießen: Aloe vera – rot, 20.12.2026"],
  ])(
    "US-KI-14 issue 3233 a watering of %o names the first plant and how many others",
    async (specimenIds, title) => {
      fakeServer([
        row({
          type: "record_watering",
          plantName: "Aloe vera – rot",
          content: { specimenIds, date: "2026-12-20" },
        }),
      ]);
      show();
      expect(await screen.findByRole("button", { name: `${title} übernehmen` })).toBeTruthy();
    },
  );

  it.each([
    ["set_specimen_location", "Standort setzen"],
    ["set_specimen_light_zone", "Lichtzone setzen"],
    ["repot_specimen", "Eintopfen oder umtopfen"],
    ["restore_specimen", "Aus dem Archiv holen"],
    ["correct_catch_date", "Fangdatum korrigieren"],
    ["record_measurement", "Messung"],
  ])("US-KI-14 issue 3233 a draft of %s names the plant it changes", async (type, label) => {
    fakeServer([row({ type, plantName: "Aloe vera – rot", content: { specimenId: "s1" } })]);
    show();
    expect(
      await screen.findByRole("button", { name: `${label}: Aloe vera – rot übernehmen` }),
    ).toBeTruthy();
  });

  it.each([
    ["etiolated", "Aloe vera – rot", "Messung: Aloe vera – rot, vergeilt"],
    ["healthy", null, "Messung: unbekannte Pflanze, gesund"],
  ])(
    "US-KI-14 issue 3233 a measurement draft also names the judged quality %s, which the keeper adopts with it",
    async (quality, plantName, title) => {
      const content = { specimenId: "s1", value: 12, quality };
      fakeServer([row({ type: "record_measurement", plantName, content })]);
      show();
      expect(await screen.findByRole("button", { name: `${title} übernehmen` })).toBeTruthy();
    },
  );

  it("US-KI-14 issue 3233 P-04 P-08 a plant that is not in the account is said to be unknown", async () => {
    fakeServer([
      row({ id: "p1", type: "repot_specimen", plantName: null, content: { specimenId: "s1" } }),
      row({
        id: "p2",
        type: "record_watering",
        plantName: null,
        content: { specimenIds: ["s1", "s2"], date: "2026-12-20" },
      }),
      row({ id: "p3", type: "record_watering", plantName: null, content: null }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Eintopfen oder umtopfen: unbekannte Pflanze");
    expect(list.textContent).toContain("Gießen: unbekannte Pflanze und 1 weitere, 20.12.2026");
    expect(
      screen.getByRole("button", { name: "Gießen: unbekannte Pflanze übernehmen" }),
    ).toBeTruthy();
  });

  it.each([
    ["its species", { speciesName: "Bogenhanf" }, {}, "Neue Pflanze: Bogenhanf"],
    [
      "its species, not by text in its content",
      { speciesName: "Bogenhanf" },
      { name: "Bert" },
      "Neue Pflanze: Bogenhanf",
    ],
    [
      "an unknown species, not by text in its content",
      { speciesName: null },
      { name: "Bert" },
      "Neue Pflanze: unbekannte Art",
    ],
  ])(
    "US-KI-14 issue 3233 a drafted new plant is titled by %s",
    async (_what, named, own, title) => {
      const content = { speciesId: "s1", marker: "rot", ...own };
      fakeServer([row({ type: "create_specimen", ...named, content })]);
      show();
      expect(await screen.findByRole("button", { name: `${title} übernehmen` })).toBeTruthy();
    },
  );

  it.each([
    ["create_location", { name: "Regal 2", kind: "indoor" }, {}, "Neuer Standort: Regal 2, innen"],
    [
      "create_location",
      { name: "Balkon", kind: "outdoor", lightZoneId: "z3" },
      { lightZoneName: "Lampe 3" },
      "Neuer Standort: Balkon, außen, Lichtzone 3",
    ],
    [
      "create_light_zone",
      { name: "Balkon", luxCeiling: 9000, ppfd: 300, daylight: true },
      {},
      "Neue Lichtzone: Balkon, Lux-Obergrenze 9.000 lx, PPFD 300 µmol/m²/s, Tageslicht reicht",
    ],
    ["apply_default_light_zones", {}, {}, "Standard-Lichtzonen"],
    ["apply_default_locations", {}, {}, "Neuer Standort: Zuhause"],
    [
      "update_location",
      { id: "l1", lightZoneId: "z1" },
      { placeName: "Regal 2", lightZoneName: "Südfenster" },
      "Standort ändern: Regal 2, Lichtzone Südfenster",
    ],
    [
      "update_location",
      { id: "l1", name: "Bad", kind: "indoor", lightZoneId: null },
      { placeName: "Regal 2" },
      "Standort ändern: Regal 2, neuer Name „Bad“, innen, keine Lichtzone",
    ],
    [
      "update_location",
      { id: "l1", lightZoneId: "z9" },
      { placeName: null, lightZoneName: null },
      "Standort ändern: unbekannter Standort, unbekannte Lichtzone",
    ],
    [
      "update_light_zone",
      { id: "z1", name: "Süd", luxCeiling: 1 },
      { placeName: "Lampe 2" },
      "Lichtzone ändern: Zone 2, neuer Name „Süd“, Lux-Obergrenze 1 lx",
    ],
    [
      "update_light_zone",
      { id: "z1", ppfd: null, daylight: false },
      { placeName: null },
      "Lichtzone ändern: unbekannte Lichtzone, PPFD unbekannt, Tageslicht reicht nicht",
    ],
    [
      "update_light_zone",
      { id: "z1", name: "Süd", daylight: null },
      { placeName: "Süd" },
      "Lichtzone ändern: Süd",
    ],
  ])(
    "US-KI-15 KI-R3 a drafted %s with %o %o names the entry and every value it sets",
    async (type, content, named, title) => {
      fakeServer([row({ type, content, ...named })]);
      show();
      // The unit keeps to its number with a no-break space.
      const plain = (text: string) => text.replaceAll("\u00a0", " ");
      const name = (n: string) => plain(n) === `${title} übernehmen`;
      expect(await screen.findByRole("button", { name })).toBeTruthy();
      const list = screen.getByRole("grid", { name: "KI-Entwürfe" });
      expect(plain(list.querySelector("strong")?.textContent ?? "")).toBe(title);
    },
  );

  it("US-QS-32 · SG-TYPE-08 a proposed species and a new plant name the species in italics", async () => {
    fakeServer([
      row({
        type: "species",
        content: { latinName: "Ficus lyrata", germanName: "Geigenfeige" },
      }),
      row({
        id: "d2",
        type: "create_specimen",
        speciesName: "Ficus carica",
        speciesLatinName: "Ficus carica",
        content: { speciesId: "s1" },
      }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Geigenfeige (Ficus lyrata)");
    expect([...list.querySelectorAll("strong i")].map((i) => i.textContent)).toEqual([
      "Ficus lyrata",
      "Ficus carica",
    ]);
  });

  it("US-KI-09 adopts and discards only open drafts, by the keeper's action", async () => {
    const calls = fakeServer([
      row(),
      row({ id: "d2", status: "adopted", content: { name: "Alt" } }),
    ]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Wunsch: Aloe vera übernehmen" }));
    await user.click(screen.getByRole("button", { name: "Wunsch: Aloe vera verwerfen" }));
    expect(calls).toEqual(["POST /ai/drafts/d1/adopt", "POST /ai/drafts/d1/discard"]);
    expect(screen.queryByRole("button", { name: "Wunsch: Alt übernehmen" })).toBeNull();
  });

  it("US-QS-32 · SG-STATE-03 a refused take-over is the error card with its mark and frees a held key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_url, init) =>
        (init?.method ?? "GET") === "GET"
          ? response(200, { drafts: [row()] })
          : response(409, { error: { code: "idempotency.key_conflict", text: "raw" } }),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Wunsch: Aloe vera übernehmen" }));
    const alert = await screen.findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    await user.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-KI-09 issue 3208 a marker draft reads 'Kennzeichen' and names the plant and the new marker", async () => {
    fakeServer([
      row({
        type: "set_specimen_marker",
        plantName: "Aloe vera – rot",
        content: { specimenId: "s1", marker: "blau" },
      }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Kennzeichen: „blau“ für Aloe vera – rot");
    expect(list.textContent).not.toContain("Markierung");
    expect(
      screen.getByRole("button", { name: "Kennzeichen: „blau“ für Aloe vera – rot übernehmen" }),
    ).toBeTruthy();
  });

  it("US-KI-09 issue 3208 a draft that removes a marker says so; a plant without a name stays stated (P-08)", async () => {
    fakeServer([
      row({
        id: "r1",
        type: "set_specimen_marker",
        plantName: "Aloe vera – rot",
        content: { specimenId: "s1", marker: null },
      }),
      row({ id: "r2", type: "set_specimen_marker", plantName: null, content: { marker: "  " } }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Kennzeichen entfernen: Aloe vera – rot");
    expect(list.textContent).toContain("Kennzeichen entfernen: unbekannte Pflanze");
  });

  it("US-ENT-08 names a decision of Discover with the species and the answer", async () => {
    fakeServer([
      row({ type: "discover_decision", content: { species: "Ficus carica", decision: "yes" } }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Entscheidung bei Entdecken: Ficus carica (Ja)");
  });
});

describe("US-QS-14 issue 1697 · the drafts show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <DraftsSkeleton label={table["drafts.loading"]} />,
      table["drafts.loading"],
    ));
});

describe("US-QS-32 · SG-BTN-01 the drafts: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 'Verwerfen' is a plain button without a border, beside the filled 'Übernehmen'", async () => {
    fakeServer([row()]);
    show();
    const discard = await screen.findByRole("button", { name: "Wunsch: Aloe vera verwerfen" });
    expect(isPlain(discard)).toBe(true);
    expect(hasOwnBorder(discard)).toBe(false);
    expect(isFilled(screen.getByRole("button", { name: "Wunsch: Aloe vera übernehmen" }))).toBe(
      true,
    );
  });
});
