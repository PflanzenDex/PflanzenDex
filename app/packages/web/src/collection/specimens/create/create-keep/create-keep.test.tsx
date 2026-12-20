// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ERROR_TEXTS } from "@pflanzendex/core";
import type { Species, Specimen } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { todayLocal } from "../../../../shared/data";
import { EMPTY_DISTRIBUTION } from "../../../insights/distribution-test-helpers";
import { answerCardRead } from "../../tests/cards-fake";
import { createPage } from "../create-plant/create-plant.test-helpers";

// US-QS-03 (#2461): "Änderung sichern" of the key-conflict banner of a plant create applies the changed form to the saved plant
// through the setters that exist. The server is simulated: the first create loses its answer, the second one meets the key.
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const species = { id: "a1", latinName: "Dracaena trifasciata", germanName: "Bogenhanf" } as Species;
const location = { id: "s1", name: "Regal Süd", lightZoneId: null, kind: "indoor" as const };
const SAVED_TEXT = "Gesichert ist: Bogenhanf. Deine Änderung ist noch nicht gesichert.";
const saved = (over: Partial<Specimen> = {}) => ({
  id: "new-1",
  speciesId: "a1",
  name: "Bogenhanf",
  marker: null,
  locationId: null,
  status: "plant",
  caughtAt: todayLocal(),
  lightZoneId: null,
  ...over,
});

type Call = { path: string; body: Record<string, unknown>; key: string | undefined };

function fakeServer(
  opts: {
    saved?: unknown;
    /** The answer of a setter by its path; the default applies the body to the saved plant. */
    setter?: (path: string) => Promise<Response> | undefined;
  } = {},
) {
  const calls: Call[] = [];
  let creates = 0;
  // The plant as the server holds it: each setter changes one field and answers the whole plant.
  let plant = saved();
  const FIELD: Record<string, string> = {
    marker: "marker",
    location: "locationId",
    "light-zone": "lightZoneId",
    "catch-date": "caughtAt",
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (init?.method === "POST") {
        const call: Call = {
          path: u.pathname,
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
          key: (init.headers as Record<string, string>)["Idempotency-Key"],
        };
        calls.push(call);
        if (u.pathname === "/specimens") {
          creates += 1;
          if (creates === 1) throw new TypeError("Failed to fetch");
          return response(409, {
            error: {
              code: "idempotency.key_conflict",
              text: "x",
              data: { saved: "saved" in opts ? opts.saved : saved() },
            },
          });
        }
        const refused = opts.setter?.(u.pathname);
        if (refused) return refused;
        const [name, value] = Object.entries(call.body)[0] ?? [];
        plant = { ...plant, [FIELD[u.pathname.split("/").pop() ?? ""] ?? String(name)]: value };
        return response(200, plant);
      }
      if (u.pathname === "/locations") return response(200, { locations: [location] });
      if (u.pathname === "/specimens/archived") return response(200, { archived: [] });
      if (u.pathname === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      return answerCardRead(u, []) ?? response(404, {});
    }),
  );
  return { calls, setters: () => calls.filter((c) => c.path !== "/specimens") };
}

/** The lost answer of the first tap, then an edited tap with the same key: the conflict banner names the saved plant. */
async function conflict(edit: () => Promise<void>, text = SAVED_TEXT) {
  const onCreated = vi.fn<(s: Specimen) => void>();
  render(createPage(species, onCreated));
  await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
  await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
  await edit();
  await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
  await screen.findByText(text);
  return onCreated;
}
const editMarkerAndLocation = async () => {
  await userEvent.type(await screen.findByLabelText("Kennzeichen (optional)"), "rot");
  await userEvent.selectOptions(screen.getByLabelText("Standort"), "s1");
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-03 Änderung sichern: a key conflict of a plant create", () => {
  it("US-QS-03 applies the changed form to the saved plant through the setters, each with a fresh key; the banner closes and the create is complete", async () => {
    const { calls, setters } = fakeServer();
    const onCreated = await conflict(editMarkerAndLocation);
    const banner = screen.getByRole("alert");
    expect(within(banner).getByRole("button", { name: "Änderung sichern" })).toBeTruthy();
    expect(within(banner).getByRole("button", { name: "Hinweis schließen" })).toBeTruthy();
    await userEvent.click(within(banner).getByRole("button", { name: "Änderung sichern" }));
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(setters().map((c) => [c.path, c.body])).toEqual([
      ["/specimens/new-1/marker", { marker: "rot" }],
      ["/specimens/new-1/location", { locationId: "s1" }],
    ]);
    expect(setters().every((c) => c.key && c.key !== calls[0]?.key)).toBe(true);
    expect(setters()[0]?.key).not.toBe(setters()[1]?.key);
    expect(onCreated.mock.calls[0]?.[0]).toMatchObject({ id: "new-1", marker: "rot" });
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
  });

  it("US-QS-03 only the fields that differ from the saved plant are sent", async () => {
    const { setters } = fakeServer({ saved: saved({ marker: "rot", name: "Bogenhanf – rot" }) });
    const onCreated = await conflict(
      editMarkerAndLocation,
      "Gesichert ist: Bogenhanf – rot. Deine Änderung ist noch nicht gesichert.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Änderung sichern" }));
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(setters().map((c) => c.path)).toEqual(["/specimens/new-1/location"]);
  });

  it("US-QS-03 a refused setter shows the German text of its code and names the fields not yet saved; a second tap sends only those", async () => {
    let refuse = true;
    const { setters } = fakeServer({
      setter: (path) =>
        refuse && path.endsWith("/location")
          ? response(404, { error: { code: "location.not_found", text: "raw" } })
          : undefined,
    });
    const onCreated = await conflict(editMarkerAndLocation);
    await userEvent.click(screen.getByRole("button", { name: "Änderung sichern" }));
    const banner = screen.getByRole("alert");
    expect(await within(banner).findByText(/Noch nicht gesichert: Standort\./)).toBeTruthy();
    expect(
      within(banner).getByText((text) => text.includes(ERROR_TEXTS["location.not_found"])),
    ).toBeTruthy();
    expect(within(banner).queryByText(/raw/)).toBeNull();
    expect(within(banner).getByText(SAVED_TEXT)).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
    expect(setters().map((c) => c.path)).toEqual([
      "/specimens/new-1/marker",
      "/specimens/new-1/location",
    ]);
    // The marker is saved: the second tap sends the location only.
    refuse = false;
    await userEvent.click(within(banner).getByRole("button", { name: "Änderung sichern" }));
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(setters().map((c) => c.path)).toEqual([
      "/specimens/new-1/marker",
      "/specimens/new-1/location",
      "/specimens/new-1/location",
    ]);
  });

  it("US-QS-03 a changed field without a setter (Steckling) is dismiss-only, and the banner says what cannot change", async () => {
    const { setters } = fakeServer();
    await conflict(async () => {
      await userEvent.click(await screen.findByLabelText("Das ist ein Steckling"));
    });
    expect(screen.queryByRole("button", { name: "Änderung sichern" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hinweis schließen" })).toBeTruthy();
    expect(
      screen.getByText("Nach dem Anlegen lässt sich nicht mehr ändern: Steckling."),
    ).toBeTruthy();
    expect(setters()).toHaveLength(0);
  });

  it("US-QS-03 a conflict that names no plant stays dismiss-only", async () => {
    fakeServer({ saved: null });
    render(createPage(species));
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await editMarkerAndLocation();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Änderung sichern" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hinweis schließen" })).toBeTruthy();
  });
});
