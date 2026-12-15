// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Species, Specimen, SpecimenCard } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DISTRIBUTION } from "../../../insights/distribution-test-helpers";
import { answerCardRead } from "../../tests/cards-fake";
import { createPage } from "./create-plant.test-helpers";

// US-BES-02 · US-QS-32 (SG-SHEET-09): the long form "Pflanze anlegen" as the content of the create sheet, for a species that
// "Mehr Angaben", the catalog or a bought wish handed over. Its server is simulated.
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  germanName: "Bogenhanf",
} as Species;
const card = (id: string, marker: string | null): SpecimenCard => ({
  id,
  name: marker ? `Bogenhanf – ${marker}` : "Bogenhanf",
  speciesId: "a1",
  marker,
  speciesName: "Bogenhanf",
  status: "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
});
const location = { id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" as const };

type Post = { body: Record<string, unknown>; key: string | undefined };

function fakeServer(opts: { cards?: SpecimenCard[]; create?: () => Promise<Response> } = {}) {
  const posts: Post[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = new URL(String(url));
    if (init?.method === "POST" && u.pathname === "/specimens") {
      posts.push({
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
        key: (init.headers as Record<string, string>)["Idempotency-Key"],
      });
      if (opts.create) return opts.create();
      return response(201, {
        id: "new-1",
        name: "Bogenhanf – rot",
        status: "plant",
        locationId: null,
      });
    }
    if (u.pathname === "/locations") return response(200, { locations: [location] });
    if (u.pathname === "/specimens/archived") return response(200, { archived: [] });
    if (u.pathname === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
    return answerCardRead(u, opts.cards ?? []) ?? response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return { fetchFn, posts };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-02 · US-QS-32 the long form in the create sheet", () => {
  it("US-BES-02 shows a skeleton first, then the species and the name fixed before saving", async () => {
    fakeServer();
    render(createPage(species));
    expect(await screen.findByText("Name: Bogenhanf")).toBeTruthy();
    expect(screen.getByText(/^Art:/, { selector: "p" }).textContent).toBe(
      "Art: Dracaena trifasciata (Bogenhanf)",
    );
    expect(screen.getByRole("form", { name: "Pflanze anlegen" })).toBeTruthy();
  });

  it("US-QS-32 · F-0194 · Q-119 the composed name is a plain line, not a framed pseudo-field, the place says Standort unbekannt and the zone select is Lichtzone (not Lichtbedarf, owner decision 2026-12-14)", async () => {
    fakeServer();
    render(createPage(species));
    const name = await screen.findByText("Name: Bogenhanf");
    expect(name.className).not.toContain("border");
    expect(name.className).not.toContain("rounded");
    const place = screen.getByLabelText("Standort");
    expect(within(place).getByRole("option", { name: "Standort unbekannt" })).toBeTruthy();
    expect(screen.getByLabelText("Lichtzone")).toBeTruthy();
    expect(screen.queryByLabelText("Lichtbedarf")).toBeNull();
    expect(screen.queryByLabelText("Eigene Lichtzone")).toBeNull();
  });

  it("US-BES-02 creates the specimen with marker and location and hands the new specimen to its caller", async () => {
    const { posts } = fakeServer();
    const onCreated = vi.fn<(s: Specimen) => void>();
    render(createPage(species, onCreated));
    expect(await screen.findByText("Name: Bogenhanf")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Kennzeichen (optional)"), "rot");
    expect(screen.getByText("Name: Bogenhanf – rot")).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Standort"), "s1");
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(onCreated.mock.calls[0]?.[0]).toMatchObject({ id: "new-1" });
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toMatchObject({ speciesId: "a1", marker: "rot", locationId: "s1" });
    expect(posts[0]?.key).toBeTruthy();
  });

  it("US-BES-02 · P-08 only the species is required: without a location it stays unknown and is not sent", async () => {
    const { posts } = fakeServer();
    render(createPage(species));
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body["locationId"]).toBeUndefined();
    expect(posts[0]?.body["marker"]).toBeUndefined();
  });

  it("US-BES-02 a taken name stays in the form with error, existing specimens and call to action", async () => {
    fakeServer({
      create: () =>
        response(409, {
          error: {
            code: "specimen.name_taken",
            text: "Eine Pflanze mit diesem Namen gibt es schon.",
            data: { name: "Bogenhanf", existing: [{ id: "e1", name: "Bogenhanf" }] },
          },
        }),
    });
    const onCreated = vi.fn();
    render(createPage(species, onCreated));
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    const box = await screen.findByRole("alert");
    expect(box.textContent).toContain("Eine Pflanze mit diesem Namen gibt es schon.");
    expect(box.textContent).toContain("Schon vorhanden: Bogenhanf");
    expect(onCreated).not.toHaveBeenCalled();
    // Typing in a marker clears the error: the next input counts.
    await userEvent.type(screen.getByLabelText("Kennzeichen (optional)"), "r");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-BES-02 · US-QS-32 after creating with an unknown location the live region says why it is unknown (issue 1644, F8)", async () => {
    fakeServer();
    render(createPage(species));
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    // The result is said to the shared live region, not shown as a toast or a note inserted above the list (DS-54).
    const said = await screen.findByText(/ist angelegt/);
    expect(said.closest('[aria-live="polite"]')).not.toBeNull();
    expect(said.textContent).toContain("Der Standort ist unbekannt");
    expect(screen.queryByRole("button", { name: "Meldung schließen" })).toBeNull();
  });

  it("US-BES-03 · FR-BES-23 the other plants of the species come from the species filter, so the marker is required", async () => {
    const others = Array.from({ length: 100 }, (_, i) => ({
      ...card(`o${i}`, null),
      speciesId: "a2",
      name: `Aaa ${String(i).padStart(3, "0")}`,
    }));
    const { fetchFn } = fakeServer({ cards: [...others, card("z1", null)] });
    render(createPage(species));
    expect(await screen.findByLabelText("Kennzeichen")).toBeTruthy();
    const ofSpecies = fetchFn.mock.calls
      .map(([url]) => new URL(String(url)))
      .filter((u) => u.pathname === "/specimens/cards" && u.searchParams.get("species") === "a1");
    expect(ofSpecies.length).toBeGreaterThan(0);
    expect(ofSpecies[0]?.searchParams.get("limit")).toBe("200");
  });

  it("US-QS-32 · SG-FORM-06 a failing load says why, with Erneut versuchen, instead of an empty sheet (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "server.error", text: "Standorte nicht ladbar." } }),
      ),
    );
    render(createPage(species));
    expect((await screen.findByRole("alert")).textContent).toContain("Standorte nicht ladbar.");
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});
