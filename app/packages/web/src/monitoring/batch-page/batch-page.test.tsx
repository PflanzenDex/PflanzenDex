// @vitest-environment jsdom
// US-BES-20: water or fertilize several plants at once. The page chooses plants by location, light zone, due list or by
// hand, logs the same event for each, names the plants it could not log (P-10) and takes the new entries back in place.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { BatchPage } from "./batch-page";

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";
const DATE = "2027-01-02";

const card = (over: Partial<SpecimenCard> & { id: string }): SpecimenCard => ({
  name: `Aloe ${over.id}`,
  speciesId: "s1",
  marker: null,
  speciesName: "Aloe",
  status: "plant",
  location: "Regal 2",
  lightZone: "Zone 2",
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: null,
  provenance: null,
  photo: null,
  lastMeasurement: null,
  treatment: null,
  moreTreatments: 0,
  ...over,
});

/** Twelve plants on "Regal 2" (zone 2) and two on "Fensterbank" (zone 3). */
const SHELF = Array.from({ length: 12 }, (_, i) => card({ id: `p${i + 1}` }));
const SILL = ["q1", "q2"].map((id) => card({ id, location: "Fensterbank", lightZone: "Zone 3" }));
const PLANTS = [...SHELF, ...SILL];

type Refused = { specimenId: string; code: string };
type Write = { path: string; body: { specimenIds: string[]; date?: string } };

interface Fake {
  cards?: SpecimenCard[];
  due?: string[] | "fail";
  refused?: Refused[];
  /** Plants that had an entry already: saved, but not in `createdSpecimenIds`. */
  had?: string[];
  removed?: number;
  /** The write does not go through. */
  failPost?: boolean;
}

/** The API as the page sees it; `writes` keeps every POST with its body. */
function server(fake: Fake = {}) {
  const writes: Write[] = [];
  const answer = (path: string, body: Write["body"]) => {
    if (path.endsWith("/unwater") || path.endsWith("/unfertilize"))
      return json(200, { date: DATE, removed: fake.removed ?? body.specimenIds.length });
    const refused = fake.refused ?? [];
    const saved = body.specimenIds.filter((id) => !refused.some((r) => r.specimenId === id));
    return json(200, {
      date: DATE,
      specimens: saved,
      createdSpecimenIds: saved.filter((id) => !fake.had?.includes(id)),
      refused,
    });
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Write["body"];
        writes.push({ path, body });
        if (fake.failPost) return json(500, { error: { code: "internal", text: "x" } });
        return answer(path, body);
      }
      const cards = fake.cards ?? PLANTS;
      if (path === "/specimens/cards") return json(200, { cards, total: cards.length, next: null });
      if (path === "/watering/due") {
        if (fake.due === "fail") return json(500, { error: { code: "internal", text: "x" } });
        return json(200, { due: (fake.due ?? []).map((specimenId) => ({ specimenId })) });
      }
      return json(404, { error: { code: "not_found", text: "x" } });
    }),
  );
  return writes;
}

function Address() {
  return <p data-testid="address">{useLocation().pathname}</p>;
}

function show(features: Record<string, boolean> = { batch_actions: true }) {
  return render(
    <MemoryRouter initialEntries={["/collection/batch"]}>
      <FeaturesProvider features={features}>
        <Routes>
          <Route path="/collection/batch" element={<BatchPage api={API} token={TOKEN} />} />
          <Route path="/collection" element={<Address />} />
        </Routes>
      </FeaturesProvider>
    </MemoryRouter>,
  );
}

/** The row of one plant; its name and place run together, so the number is ended by "not a digit" (p1 is not p12). */
const row = (id: string) => (name: string) =>
  name.startsWith(`Aloe ${id}`) && !/\d/.test(name.charAt(`Aloe ${id}`.length));
const ready = () => screen.findByRole("checkbox", { name: row("p1") });
const select = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Auswahl" });
const save = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: /eintragen$|^Eintragen$/ });
const ticked = () =>
  within(screen.getByRole("grid", { name: "Pflanzen" }))
    .getAllByRole<HTMLInputElement>("checkbox")
    .filter((box) => box.checked);
const undo = () => screen.findByRole("button", { name: /^Rückgängig/ });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-20 choose the plants", () => {
  it("US-BES-20 nothing is chosen at the start and the button says what is missing (P-09)", async () => {
    server();
    show();
    await ready();
    expect(ticked()).toHaveLength(0);
    expect(save().disabled).toBe(true);
    expect(screen.getByText("Wähle mindestens eine Pflanze aus.")).toBeTruthy();
  });

  it("US-BES-20 a location ticks its twelve plants", async () => {
    server();
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Regal 2");
    expect(ticked()).toHaveLength(12);
    expect(screen.getByRole("button", { name: /^12\s+Pflanzen eintragen$/ })).toBe(save());
  });

  it("US-BES-20 a light zone ticks its plants", async () => {
    server();
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "zone:Zone 3");
    expect(ticked()).toHaveLength(2);
  });

  it("US-BES-20 the due list ticks the plants that are due today", async () => {
    server({ due: ["p2", "q1"] });
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "due");
    await waitFor(() => expect(ticked()).toHaveLength(2));
  });

  it("US-BES-20 no plant due is said, not left silent (P-10)", async () => {
    server({ due: [] });
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "due");
    expect(await screen.findByText("Heute ist keine Pflanze zum Gießen fällig.")).toBeTruthy();
  });

  it("US-BES-20 a due list that cannot be read says so and offers the retry (P-10)", async () => {
    server({ due: "fail" });
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "due");
    expect(
      await screen.findByText(/Die fälligen Pflanzen konnten nicht geladen werden\./),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });

  it("US-BES-20 a tick by hand goes on from the preselection", async () => {
    server();
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Fensterbank");
    await user.click(screen.getByRole("checkbox", { name: row("q2") }));
    expect(select().value).toBe("hand");
    expect(ticked()).toHaveLength(1);
    await user.click(screen.getByRole("checkbox", { name: row("p1") }));
    expect(screen.getByRole("button", { name: /^2\s+Pflanzen eintragen$/ })).toBe(save());
  });

  it("US-BES-20 'Alle auswählen' ticks every plant and unticks it again", async () => {
    server();
    const user = userEvent.setup();
    show();
    await ready();
    const all = screen.getByRole("checkbox", { name: "Alle auswählen" });
    await user.click(all);
    expect(ticked()).toHaveLength(14);
    await user.click(all);
    expect(ticked()).toHaveLength(0);
  });

  it("US-BES-20 more than 100 plants are refused before anything is sent", async () => {
    const many = Array.from({ length: 101 }, (_, i) => card({ id: `p${i + 1}` }));
    const writes = server({ cards: many });
    const user = userEvent.setup();
    show();
    await ready();
    await user.click(screen.getByRole("checkbox", { name: "Alle auswählen" }));
    expect(screen.getByText("Höchstens 100 auf einmal.")).toBeTruthy();
    expect(save().disabled).toBe(true);
    await user.click(save());
    expect(writes).toHaveLength(0);
  });
});

describe("US-BES-20 log the same event for all of them", () => {
  it("US-BES-20 'Gegossen' for a location sends its twelve plants and reports the result", async () => {
    const writes = server();
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Regal 2");
    await user.click(save());
    expect(await screen.findByText("12 gegossen.")).toBeTruthy();
    // The line is the button's description and stands before the list, in the place of the hint (SG-FEED-05).
    expect(save().getAttribute("aria-describedby")).toBe("batch-save-hint");
    expect(document.getElementById("batch-save-hint")?.textContent).toBe("12 gegossen.");
    expect(writes).toHaveLength(1);
    expect(writes[0]?.path).toBe("/watering/batch");
    expect(writes[0]?.body.specimenIds).toEqual(SHELF.map((c) => c.id));
    await waitFor(() => expect(ticked()).toHaveLength(0));
  });

  it("US-BES-20 'Gedüngt' sends the fertilizing route", async () => {
    const writes = server();
    const user = userEvent.setup();
    show();
    await ready();
    await user.click(screen.getByRole("button", { name: "Gedüngt" }));
    await user.selectOptions(select(), "location:Fensterbank");
    await user.click(save());
    expect(await screen.findByText("2 gedüngt.")).toBeTruthy();
    expect(writes[0]?.path).toBe("/fertilizing/batch");
  });

  it("US-BES-20 a refused plant is named with its reason and stays chosen, the others are saved (P-10)", async () => {
    server({ refused: [{ specimenId: "p3", code: "specimen.archived" }] });
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Regal 2");
    await user.click(save());
    expect(await screen.findByText("11 gegossen. 1 nicht, siehe unten.")).toBeTruthy();
    const notice = screen.getByText("1 Pflanze wurde nicht eingetragen").closest("[role]");
    expect(notice?.textContent).toContain("Aloe p3");
    expect(notice?.textContent).toContain("archiviert");
    // The refusals stand below the list, so no row moves when they come or go (SG-FEED-05).
    const list = screen.getByRole("grid", { name: "Pflanzen" });
    expect(list.compareDocumentPosition(notice as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(ticked()).toHaveLength(1);
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: row("p3") }).checked).toBe(true);
  });

  it("US-BES-20 with new, logged and refused plants the alert says how many were logged already", async () => {
    server({ had: ["q2"], refused: [{ specimenId: "q1", code: "specimen.archived" }] });
    const user = userEvent.setup();
    show();
    await ready();
    await user.click(screen.getByRole("checkbox", { name: "Alle auswählen" }));
    await user.click(save());
    expect(await screen.findByText("13 gegossen. 1 nicht, siehe unten.")).toBeTruthy();
    expect(screen.getByText("1 Pflanze hatte heute schon einen Eintrag.")).toBeTruthy();
  });

  it("US-BES-20 nothing saved is said by the button, with the reasons below (P-10)", async () => {
    server({ refused: [{ specimenId: "q1", code: "specimen.archived" }] });
    const user = userEvent.setup();
    show();
    await ready();
    await user.click(screen.getByRole("checkbox", { name: row("q1") }));
    await user.click(save());
    expect(await screen.findByText("Nichts eingetragen, siehe unten.")).toBeTruthy();
    expect(screen.getByText("1 Pflanze wurde nicht eingetragen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-BES-20 a failed write is said and the choice stays", async () => {
    server({ failPost: true });
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Regal 2");
    await user.click(save());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(ticked()).toHaveLength(12);
  });
});

describe("US-BES-20 take it back", () => {
  it("US-BES-20 'Rückgängig' takes back only the new entries of that day (UW-8)", async () => {
    const writes = server({ had: ["q2"] });
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Fensterbank");
    await user.click(save());
    expect(await screen.findByText("1 gegossen. 1 war schon eingetragen.")).toBeTruthy();
    await user.click(await undo());
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toMatchObject({
      path: "/watering/unwater",
      body: { specimenIds: ["q1"], date: DATE },
    });
  });

  it("US-BES-20 'Rückgängig' after Gedüngt uses the fertilizing undo", async () => {
    const writes = server();
    const user = userEvent.setup();
    show();
    await ready();
    await user.click(screen.getByRole("button", { name: "Gedüngt" }));
    await user.selectOptions(select(), "location:Fensterbank");
    await user.click(save());
    await user.click(await undo());
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]).toMatchObject({
      path: "/fertilizing/unfertilize",
      body: { specimenIds: ["q1", "q2"], date: DATE },
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull());
  });

  it("US-BES-20 no undo when every plant had an entry already: nothing may be removed", async () => {
    server({ had: ["q1", "q2"] });
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Fensterbank");
    await user.click(save());
    expect(await screen.findByText("2 waren schon eingetragen.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-BES-20 the undo takes the focus of the switched-off button and stays when the keeper ticks again", async () => {
    server();
    const user = userEvent.setup();
    show();
    await ready();
    await user.selectOptions(select(), "location:Fensterbank");
    await user.click(save());
    const back = await undo();
    expect(document.activeElement).toBe(back);
    await user.click(screen.getByRole("checkbox", { name: row("p1") }));
    expect(screen.getByRole("button", { name: /^Rückgängig/ })).toBe(back);
    expect(screen.getByText("2 gegossen.")).toBeTruthy();
  });
});

describe("US-BES-20 the switch (US-ONB-09)", () => {
  it("US-BES-20 switched off, the address leads to the collection (P-12)", async () => {
    server();
    show({ batch_actions: false });
    expect((await screen.findByTestId("address")).textContent).toBe("/collection");
  });
});
