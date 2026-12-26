// @vitest-environment jsdom
import * as React from "react";
import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { SpecimenCard } from "@pflanzendex/core";
import { AddPlant } from "./add-plant";
import { useFirstPlant } from "../onboarding/onboarding-wizard/use-first-plant";
import { ADD_PLANT_ADDRESS } from "../../../shared/patterns/navigation/navigation/navigation";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { byTextContent } from "@/shared/testing/by-text-content";
import { FeaturesProvider } from "@/shared/data";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import {
  expectInactiveOffline,
  goOffline,
  goOnline,
  OFFLINE_REASON,
} from "@/shared/testing/network-state";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const ZONES = [
  { id: "z2", name: "Zone 2", luxCeiling: 15000, ppfd: null, sortOrder: 2, daylight: false },
  { id: "z4", name: "Zone 4", luxCeiling: 60000, ppfd: null, sortOrder: 4, daylight: false },
];
const LOCATIONS = [
  { id: "l1", name: "Zuhause", lightZoneId: null, kind: "indoor" },
  { id: "l2", name: "Balkon", lightZoneId: "z4", kind: "outdoor" },
];
const HIT = { id: "sp1", latinName: "Monstera deliciosa", germanName: "Fensterblatt" };
const SPECIES = { ...HIT, lightDemandLux: 12000, standardLevel: 2, softLeaf: false };
/** A species that names no light need (P-08): the catalog has no lux value and no default level for it (Q-119). */
const NO_NEED = { ...HIT, lightDemandLux: null, standardLevel: null, softLeaf: null };
const CARDS = [
  { id: "e0", name: "A", speciesId: "x", location: "Zuhause", caughtAt: "2026-01-01" },
  { id: "e9", name: "B", speciesId: "y", location: "Balkon", caughtAt: "2026-05-01" },
];

const writes: { path: string; body: Record<string, unknown>; key: string | null }[] = [];
/** A refusal the server gives a write instead of saving it (its error code); `null` saves. */
type Refuse = (body: Record<string, unknown>) => { code: string } | null;

function server(
  cards: unknown[] = CARDS,
  zones: unknown[] = ZONES,
  locations: unknown[] = LOCATIONS,
  refuse: Refuse = () => null,
  species: unknown = SPECIES,
) {
  writes.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        writes.push({ path, body, key: new Headers(init.headers).get("Idempotency-Key") });
        const refused = refuse(body);
        if (refused) return response(409, { error: { code: refused.code, text: refused.code } });
        return response(201, {
          id: "e1",
          speciesId: "sp1",
          name: "Fensterblatt",
          status: "plant",
          locationId: null,
        });
      }
      if (path === "/light-zones") return response(200, { zones });
      if (path === "/locations") return response(200, { locations });
      if (path.startsWith("/specimens/cards"))
        return answerCardRead(new URL(String(url)), cards as SpecimenCard[]) ?? response(404, {});
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (path === "/species") return response(200, { species: [HIT] });
      if (path === "/species/sp1") return response(200, species);
      return response(404, {});
    }),
  );
}
const get = async (url: string) => {
  const r = await fetch(url, { headers: { Authorization: "Bearer tok" } });
  return r.ok
    ? { ok: true as const, value: (await r.json()) as never }
    : { ok: false as const, error: { code: "server.error" } };
};
const LOOKUP = {
  search: async (api: string, _t: string, text: string) => {
    const r = await get(`${api}/species?q=${encodeURIComponent(text)}`);
    return r.ok ? { ok: true as const, value: (r.value as { species: never[] }).species } : r;
  },
  load: (api: string, _t: string, id: string) => get(`${api}/species/${id}`),
};
let address = "";
/** The address the app shows: the sheet "Pflanze anlegen" is `?sheet=new-plant` of the plants (US-QS-32, SG-SHEET-09). */
function Probe() {
  const location = useLocation();
  address = location.pathname + location.search;
  return null;
}
/** The step back of the browser (the sheet hides the page behind it, so a test presses this button with `fireEvent`). */
function Back() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>Browser zurück</button>;
}
const props = {
  lookup: LOOKUP,
  api: "http://api",
  token,
  onCatalog: () => {},
};
/** The sheet at its address, above the list of the plants, around `content` (the default is the sheet itself). */
const hosted = (content: ReactNode) =>
  render(
    <MemoryRouter initialEntries={["/collection?view=plants", ADD_PLANT_ADDRESS]} initialIndex={1}>
      <Probe />
      <LayerHost>{content}</LayerHost>
      <Back />
    </MemoryRouter>,
  );
const view = () => hosted(<AddPlant {...props} />);
/** The sheet is gone and the page of the new plant is the address (US-QS-32, SG-SHEET-09). */
const landed = () => waitFor(() => expect(address).toContain("/collection/plant/e1"));
/** Types a search and taps the suggestion: that is the choice, and it opens step 2 at once (F-0181). */
async function toSave() {
  await userEvent.type(await screen.findByLabelText("Art"), "Monstera");
  await userEvent.click(await screen.findByRole("button", { name: /Monstera deliciosa/ }));
}

beforeEach(() => setViewportWidth(360));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-ONB-01 a further plant uses the two steps of the first plant (#896)", () => {
  it("US-ONB-01 the page is titled Pflanze anlegen and starts with the species search", async () => {
    server();
    view();
    expect(await screen.findByRole("heading", { name: "Pflanze anlegen" })).toBeTruthy();
    expect(screen.getByText("Schritt 1 von 2: Art wählen")).toBeTruthy();
  });

  it("US-ONB-01 the place of the last plant is suggested with its light and sent only as shown", async () => {
    server();
    view();
    await toSave();
    const place = (await screen.findByLabelText("Standort")) as HTMLSelectElement;
    expect(await screen.findByRole("option", { name: "Balkon (Zone 4)" })).toBeTruthy();
    expect(place.value).toBe("l2");
    // The save waits for the rule of the species, which its section reports after its chunk loads (issue 1638).
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    const body = writes.find((w) => w.path === "/specimens")?.body;
    expect(body?.["locationId"]).toBe("l2");
    expect(body).not.toHaveProperty("lightZoneId");
  });

  it("US-ONB-01 choosing Standort unbekannt stores no place, nothing is saved unseen", async () => {
    server();
    view();
    await toSave();
    await userEvent.selectOptions(await screen.findByLabelText("Standort"), "");
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).not.toHaveProperty("locationId");
  });

  it("US-QS-32 · F-0194 step 2 and the long form say the empty place the same way: Standort unbekannt", async () => {
    server();
    view();
    await toSave();
    const place = (await screen.findByLabelText("Standort")) as HTMLSelectElement;
    expect(within(place).getByRole("option", { name: "Standort unbekannt" })).toBeTruthy();
    expect(within(place).queryByRole("option", { name: "Keiner" })).toBeNull();
    expect(within(place).queryByRole("option", { name: /noch unbekannt/ })).toBeNull();
  });

  it("US-ONB-01 without a plant at a place nothing is suggested", async () => {
    server([]);
    view();
    await toSave();
    const place = (await screen.findByLabelText("Standort")) as HTMLSelectElement;
    expect(place.value).toBe("");
  });
});

describe("US-ONB-01 · US-BES-04 the first-plant steps (issue 1045)", () => {
  it("US-ONB-01 a place under cutting light is no suggestion for a plant that is not a cutting", async () => {
    const cutting = {
      id: "z1",
      name: "Zone 1 · Stecklingslicht",
      luxCeiling: 1500,
      ppfd: null,
      sortOrder: 1,
      daylight: false,
    };
    const box = { id: "l3", name: "Stecklingsbox", lightZoneId: "z1", kind: "indoor" };
    server(
      [{ id: "e7", name: "C", speciesId: "x", location: "Stecklingsbox", caughtAt: "2026-09-01" }],
      [cutting, ...ZONES],
      [box, ...LOCATIONS],
    );
    view();
    await toSave();
    const place = (await screen.findByLabelText("Standort")) as HTMLSelectElement;
    expect(await screen.findByRole("option", { name: "Balkon (Zone 4)" })).toBeTruthy();
    expect(place.value).toBe("");
  });

  it("US-QS-32 · F-0181 the suggestions are rows of one flat group, with no picked state and no Weiter", async () => {
    server();
    view();
    await userEvent.type(await screen.findByLabelText("Art"), "Monstera");
    const hit = await screen.findByRole("button", { name: /Monstera deliciosa/ });
    expect(hit.hasAttribute("aria-pressed")).toBe(false);
    expect(hit.closest("ul")).not.toBeNull();
    expect(within(hit).getByText("Fensterblatt")).toBeTruthy();
    expect(within(hit).getByText("Monstera deliciosa").tagName).toBe("I");
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(screen.queryByText("Welche Pflanze?")).toBeNull();
  });

  it("US-QS-32 · F-0181 a tap on a row goes straight to step 2 with the species, and Zurück returns with the search kept", async () => {
    server();
    view();
    await toSave();
    expect(await screen.findByRole("button", { name: "Anlegen" })).toBeTruthy();
    expect(screen.getByText("Schritt 2 von 2: Pflanze sichern")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    expect((await screen.findByLabelText("Art")) as HTMLInputElement).toHaveProperty(
      "value",
      "Monstera",
    );
    expect(screen.queryByRole("button", { name: "Anlegen" })).toBeNull();
  });
});

/** The disclosure "Mehr Angaben" of step 2: the native `details` around the further fields (DS-66). */
const moreGroup = () => screen.getByText("Mehr Angaben").closest("details") as HTMLDetailsElement;
const openMore = async () => {
  await userEvent.click(await screen.findByText("Mehr Angaben"));
  await waitFor(() => expect(moreGroup().open).toBe(true));
};

describe("US-QS-32 · F-0194 the further fields of step 2 unfold in place, under the words of the long form", () => {
  it("US-QS-32 · F-0194 'Mehr Angaben' is a disclosure in step 2: it opens in place and shows Steckling and Fangdatum, the step and the sheet stay", async () => {
    server();
    view();
    await toSave();
    await screen.findByText("Mehr Angaben");
    expect(moreGroup().open).toBe(false);
    await openMore();
    const group = within(moreGroup());
    expect(group.getByLabelText("Das ist ein Steckling")).toBeTruthy();
    expect(group.getByLabelText("Fangdatum")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Schritt 2 von 2: Pflanze sichern" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Anlegen" })).toBeTruthy();
    // No second form and no swap to the long form: the sheet holds the one step (the place stays above the group).
    expect(screen.queryByRole("form", { name: "Pflanze anlegen" })).toBeNull();
    expect(address).toBe(ADD_PLANT_ADDRESS);
    expect(moreGroup().contains(screen.getByLabelText("Standort"))).toBe(false);
  });

  it("US-QS-32 · F-0194 the place is not behind 'Mehr Angaben': it stays in step 2 where the keeper sets it", async () => {
    server();
    view();
    await toSave();
    const place = await screen.findByLabelText("Standort");
    expect(place.closest("details")).toBeNull();
  });

  it("US-QS-32 · F-0194 nothing from the group is sent while it is closed: no cutting, no catch date", async () => {
    server();
    view();
    await toSave();
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    const body = writes.find((w) => w.path === "/specimens")?.body;
    expect(body).not.toHaveProperty("status");
    expect(body).not.toHaveProperty("catchDate");
  });

  it("US-QS-32 · F-0194 a cutting ticked in the group is saved as a cutting, and the group stays open while it is ticked (P-10)", async () => {
    server();
    view();
    await toSave();
    await openMore();
    await userEvent.click(within(moreGroup()).getByLabelText("Das ist ein Steckling"));
    // A filled field cannot be hidden: its summary does not close the group any more (DS-66).
    await userEvent.click(screen.getByText("Mehr Angaben"));
    expect(moreGroup().open).toBe(true);
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({
      speciesId: "sp1",
      status: "cutting",
    });
  });

  it("US-QS-32 · F-0194 a back-dated catch date is saved, an untouched one sends nothing (the server uses the local today)", async () => {
    server();
    view();
    await toSave();
    await openMore();
    fireEvent.change(within(moreGroup()).getByLabelText("Fangdatum"), {
      target: { value: "2026-01-15" },
    });
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({
      catchDate: "2026-01-15",
    });
    cleanup();
    server();
    view();
    await toSave();
    await openMore();
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).not.toHaveProperty("catchDate");
  });

  it("US-QS-32 · F-0194 what the group holds survives Zurück: the cutting and the open group are still there", async () => {
    server();
    view();
    await toSave();
    await openMore();
    await userEvent.click(within(moreGroup()).getByLabelText("Das ist ein Steckling"));
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    await userEvent.click(await screen.findByRole("button", { name: /Monstera deliciosa/ }));
    await screen.findByText("Mehr Angaben");
    expect(moreGroup().open).toBe(true);
    expect((screen.getByLabelText("Das ist ein Steckling") as HTMLInputElement).checked).toBe(true);
  });

  it("US-QS-32 · F-0194 there is one confirming action and its label is Anlegen, with no Weiter, no Speichern and no 'Mehr Angaben' button", async () => {
    server();
    view();
    await toSave();
    await screen.findByText("Mehr Angaben");
    expect(screen.getAllByRole("button", { name: "Anlegen" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Weiter|Speichern|Sichern/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mehr Angaben" })).toBeNull();
  });
});

describe("US-QS-32 · Q-119 the light need shows in step 2 only when the species names no value", () => {
  it("US-QS-32 · Q-119 a species with a value: no Lichtbedarf in step 2, it sits behind 'Mehr Angaben' with the hint 'Von der Art übernommen.'", async () => {
    server();
    view();
    await toSave();
    await screen.findByText("Mehr Angaben");
    await untilSaveEnabled();
    const group = moreGroup();
    expect(group.open).toBe(false);
    // The select is inside the closed group, nowhere above it.
    const select = screen.getByLabelText("Lichtbedarf");
    expect(group.contains(select)).toBe(true);
    await openMore();
    const field = within(moreGroup()).getByRole("combobox", { name: "Lichtbedarf" });
    expect(within(field).getByRole("option", { name: /^Zone \d \(laut Art\)$/ })).toBeTruthy();
    expect(within(moreGroup()).getByText("Von der Art übernommen.")).toBeTruthy();
    expect(
      screen.queryByText("Die Art nennt keinen Lichtbedarf. Trage ihn ein, wenn du ihn kennst."),
    ).toBeNull();
    expect(
      screen.queryByText("Der Lichtbedarf kommt von der Art. Du kannst ihn ändern."),
    ).toBeNull();
  });

  it("US-QS-32 · Q-119 · P-08 a species without a value: the field stands in step 2 itself, empty, with the hint to enter it when known", async () => {
    server(CARDS, ZONES, LOCATIONS, () => null, NO_NEED);
    view();
    await toSave();
    const field = (await screen.findByRole("combobox", {
      name: "Lichtbedarf",
    })) as HTMLSelectElement;
    expect(field.closest("details")).toBeNull();
    expect(field.value).toBe("");
    expect(
      within(field).getByRole("option", { name: "Unbekannt, die Art nennt keinen Wert" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Die Art nennt keinen Lichtbedarf. Trage ihn ein, wenn du ihn kennst."),
    ).toBeTruthy();
    expect(screen.queryByText("Von der Art übernommen.")).toBeNull();
    // Steckling and Fangdatum are still in the group, which holds no Lichtbedarf then.
    expect(within(moreGroup()).queryByLabelText("Lichtbedarf")).toBeNull();
  });

  it("US-QS-32 · Q-119 a light need entered for a species without a value is sent as the zone", async () => {
    server(CARDS, ZONES, LOCATIONS, () => null, NO_NEED);
    view();
    await toSave();
    await userEvent.selectOptions(
      await screen.findByRole("combobox", { name: "Lichtbedarf" }),
      "z4",
    );
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({ lightZoneId: "z4" });
  });

  it("US-QS-32 · Q-119 a zone the keeper chose behind 'Mehr Angaben' is sent and keeps the group open", async () => {
    server();
    view();
    await toSave();
    await openMore();
    await userEvent.selectOptions(
      within(moreGroup()).getByRole("combobox", { name: "Lichtbedarf" }),
      "z4",
    );
    await userEvent.click(screen.getByText("Mehr Angaben"));
    expect(moreGroup().open).toBe(true);
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({ lightZoneId: "z4" });
  });
});

describe("US-QS-32 · SG-SHEET-09 Pflanze anlegen is a modal sheet at full height with its actions in the top bar", () => {
  it("US-QS-32 · SG-SHEET-09 it opens as a sheet at full height, not as a page: a dialog named Pflanze anlegen with one title", async () => {
    server();
    view();
    const sheet = await screen.findByRole("dialog", { name: "Pflanze anlegen" });
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    expect(within(sheet).getAllByRole("heading", { name: "Pflanze anlegen" })).toHaveLength(1);
    // The sheet has both heights and opens at the full one (SG-SHEET-02): it is as high as the window.
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).not.toBeNull());
    expect(sheet.style.getPropertyValue("--sheet-height")).not.toBe("auto");
  });

  it("US-QS-32 · SG-SHEET-04 step 1 has a form-less bar: the close at the leading edge, the title between, no action and no Weiter", async () => {
    server();
    view();
    const sheet = await screen.findByRole("dialog", { name: "Pflanze anlegen" });
    const close = await within(sheet).findByRole("button", { name: "Schließen" });
    const title = within(sheet).getByRole("heading", { name: "Pflanze anlegen" });
    const bar = sheet.querySelector("[data-top-bar]") as HTMLElement;
    expect(bar.contains(close) && bar.contains(title)).toBe(true);
    expect(close.closest("[data-top-bar-leading]")).not.toBeNull();
    expect(close.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(within(sheet).queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Anlegen" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Abbrechen" })).toBeNull();
    // No footer: nothing of the sheet's actions is below the content.
    expect(sheet.querySelector("[data-layer-bar]")).toBeNull();
  });

  it("US-QS-32 · SG-SHEET-04 step 2 has Abbrechen at the leading edge, the title between and 'Anlegen' at the trailing edge, in one bar", async () => {
    server();
    view();
    await toSave();
    const sheet = await screen.findByRole("dialog", { name: "Pflanze anlegen" });
    const cancel = await within(sheet).findByRole("button", { name: "Abbrechen" });
    const create = within(sheet).getByRole("button", { name: "Anlegen" });
    const title = within(sheet).getByRole("heading", { name: "Pflanze anlegen" });
    const bar = sheet.querySelector("[data-top-bar]") as HTMLElement;
    expect(bar.contains(cancel) && bar.contains(title) && bar.contains(create)).toBe(true);
    expect(cancel.closest("[data-top-bar-leading]")).not.toBeNull();
    expect(create.closest("[data-top-bar-trailing]")).not.toBeNull();
    expect(cancel.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(title.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(within(sheet).queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Schließen" })).toBeNull();
  });

  it("US-QS-32 · SG-FORM-06 closing step 1 without input leaves at once; with typed text it asks 'Eingabe verwerfen?' first; step 2 asks with Abbrechen", async () => {
    server();
    view();
    await userEvent.click(await screen.findByRole("button", { name: "Schließen" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze anlegen" })).toBeNull(),
    );
    expect(address).not.toContain("sheet=new-plant");
    cleanup();
    server();
    view();
    await toSave();
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    const question = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    expect(address).toContain("sheet=new-plant");
    await userEvent.click(within(question).getByRole("button", { name: "Eingabe verwerfen" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze anlegen" })).toBeNull(),
    );
    expect(writes).toEqual([]);
  });

  it("US-QS-32 · SG-FORM-06 typed text of the search is input too: the close asks before it is discarded", async () => {
    server();
    view();
    await userEvent.type(await screen.findByLabelText("Art"), "Mon");
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(await screen.findByRole("dialog", { name: "Eingabe verwerfen?" })).toBeTruthy();
  });

  it("US-QS-32 · SG-SHEET-09 after the save the sheet closes and the page of the new plant opens, with no done screen", async () => {
    server();
    view();
    await toSave();
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(address).toBe("/collection/plant/e1");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze anlegen" })).toBeNull(),
    );
    expect(screen.queryByRole("button", { name: "Noch eine Pflanze" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Zur Sammlung" })).toBeNull();
    // Closing after the save asks nothing, although a species was chosen.
    expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull();
  });

  it("US-QS-32 · SG-SHEET-09 the live region says what was saved, once", async () => {
    server();
    render(
      <AnnouncerProvider>
        <MemoryRouter
          initialEntries={["/collection?view=plants", ADD_PLANT_ADDRESS]}
          initialIndex={1}
        >
          <Probe />
          <LayerHost>
            <AddPlant {...props} />
          </LayerHost>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await toSave();
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(liveRegionsSaying("ist angelegt").map((el) => el.textContent)).toEqual([
      "Fensterblatt ist angelegt",
    ]);
  });

  it("US-QS-32 · SG-SHEET-09 Back from the page of the new plant lands on the list, not on the sheet again", async () => {
    server();
    view();
    await toSave();
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    fireEvent.click(screen.getByText("Browser zurück"));
    await waitFor(() => expect(address).toBe("/collection?view=plants"));
  });

  it("US-QS-32 · SG-NAV-05 · F-0179 the system Back from step 2 returns to step 1 with the pick kept; Back again asks 'Eingabe verwerfen?' and then leaves to the list", async () => {
    server();
    view();
    await toSave();
    await screen.findByRole("button", { name: "Anlegen" });
    fireEvent.click(screen.getByText("Browser zurück"));
    // Step 1 shows again, the sheet is still open and asks nothing yet; the search is kept.
    expect(
      await screen.findByRole("heading", { name: "Schritt 1 von 2: Art wählen" }),
    ).toBeTruthy();
    expect(address).toContain("sheet=new-plant");
    expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull();
    expect((screen.getByLabelText("Art") as HTMLInputElement).value).toBe("Monstera");
    expect(await screen.findByRole("button", { name: /Monstera deliciosa/ })).toBeTruthy();
    // The next Back leaves the form, and with input it asks first (SG-FORM-06).
    fireEvent.click(screen.getByText("Browser zurück"));
    const question = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    expect(address).toContain("sheet=new-plant");
    await userEvent.click(within(question).getByRole("button", { name: "Eingabe verwerfen" }));
    await waitFor(() => expect(address).toBe("/collection?view=plants"));
    expect(writes).toEqual([]);
  });

  it("US-QS-32 · F-0179 after the step back a tap on the same row opens the second step again, and the chevron-free Zurück does the same step as the system Back", async () => {
    server();
    view();
    await toSave();
    fireEvent.click(screen.getByText("Browser zurück"));
    await screen.findByRole("heading", { name: "Schritt 1 von 2: Art wählen" });
    await userEvent.click(await screen.findByRole("button", { name: /Monstera deliciosa/ }));
    expect(await screen.findByRole("button", { name: "Anlegen" })).toBeTruthy();
    // Zurück of the page goes to step 1 as the system Back does, and the next Back still asks.
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    await screen.findByRole("heading", { name: "Schritt 1 von 2: Art wählen" });
    fireEvent.click(screen.getByText("Browser zurück"));
    expect(await screen.findByRole("dialog", { name: "Eingabe verwerfen?" })).toBeTruthy();
  });

  it("US-QS-32 the old address /collection/new redirects to the sheet, so old links keep working", async () => {
    const { legacyRoutes } = await import("../../legacy-routes/legacy-routes");
    const { Route, Routes } = await import("react-router");
    server();
    render(
      <MemoryRouter initialEntries={["/collection/new"]}>
        <Probe />
        {/* The destination of the redirect: the list of the collection, which the test does not render. */}
        <Routes>
          {legacyRoutes()}
          <Route path="/collection" element={null} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(address).toBe(ADD_PLANT_ADDRESS));
  });

  it("US-QS-32 · SG-BTN-01 the step's back is a plain button, and 'Mehr Angaben' is no button at all but the disclosure of the step (ADR 0017, F-0194)", async () => {
    server();
    view();
    await toSave();
    const back = screen.getByRole("button", { name: "Zurück" }).className.split(/\s+/);
    expect(back).toContain("text-primary");
    expect(back.some((c) => /^(border|bg)(-|$)/.test(c))).toBe(false);
    expect(screen.queryByRole("button", { name: "Mehr Angaben" })).toBeNull();
    expect(screen.getByText("Mehr Angaben").closest("summary")).not.toBeNull();
  });

  it("US-QS-32 · F-0068 · Q-118 step 1 asks no question above the field and step 2 has no label under the step line: both headings are for the screen reader", async () => {
    server();
    view();
    const section = (heading: HTMLElement) => heading.className.split(/\s+/);
    const choose = await screen.findByRole("heading", { level: 2, name: /Art wählen/ });
    expect(section(choose)).toContain("sr-only");
    expect(screen.queryByText("Welche Pflanze?")).toBeNull();
    await toSave();
    const save = await screen.findByRole("heading", { level: 2, name: /Schritt 2 von 2/ });
    expect(section(save)).toContain("sr-only");
  });

  it("US-QS-32 step 2 shows 'Pflanze sichern' once, in the step line, and keeps one heading that takes the focus", async () => {
    server();
    view();
    await toSave();
    const heading = await screen.findByRole("heading", {
      name: "Schritt 2 von 2: Pflanze sichern",
    });
    expect(screen.getAllByRole("heading", { name: /Pflanze sichern/ })).toEqual([heading]);
    expect(document.activeElement).toBe(heading);
    const shown = screen
      .getAllByText(/Pflanze sichern/)
      .filter((el) => !el.closest(".sr-only, button"));
    expect(shown.map((el) => el.textContent)).toEqual(["Schritt 2 von 2: Pflanze sichern"]);
  });
});

const LONG_SPECIES = { ...SPECIES, hit: null } as never;
const longProps = () => ({
  ...props,
  species: LONG_SPECIES,
  onCreated: vi.fn(),
  onDismiss: vi.fn(),
});

describe("US-BES-02 · US-QS-32 · SG-SHEET-09 a species handed over turns the sheet into the long form for it", () => {
  const long = (extra: Record<string, unknown> = {}) => {
    const given = { ...longProps(), ...extra };
    hosted(<AddPlant {...given} />);
    return given;
  };

  it("US-QS-32 · SG-SHEET-09 it is the same sheet: one dialog named Pflanze anlegen, Abbrechen leading, Anlegen trailing, no Weiter", async () => {
    server();
    long();
    const sheet = await screen.findByRole("dialog", { name: "Pflanze anlegen" });
    const form = await within(sheet).findByRole("form", { name: "Pflanze anlegen" });
    expect(within(form).getByLabelText("Fangdatum")).toBeTruthy();
    expect(within(sheet).getAllByRole("heading", { name: "Pflanze anlegen" })).toHaveLength(1);
    const bar = sheet.querySelector("[data-top-bar]") as HTMLElement;
    expect(
      within(bar).getByRole("button", { name: "Abbrechen" }).closest("[data-top-bar-leading]"),
    ).not.toBeNull();
    expect(
      within(bar).getByRole("button", { name: "Anlegen" }).closest("[data-top-bar-trailing]"),
    ).not.toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Mehr Angaben" })).toBeNull();
  });

  it("US-BES-02 · US-QS-32 saving sends the form, hands the specimen to the app and lands on the page of the new plant, with no done screen", async () => {
    server();
    const given = long();
    await userEvent.type(await screen.findByLabelText("Kennzeichen (optional)"), "rot");
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    await landed();
    expect(address).toBe("/collection/plant/e1");
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({
      speciesId: "sp1",
      marker: "rot",
    });
    expect(given.onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "e1" }));
    // Closing after the save asks nothing, although input was typed.
    expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull();
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze anlegen" })).toBeNull(),
    );
  });

  it("US-BES-02 · US-QS-32 the live region says what was saved once, by the text of the form (SG-FEED-04)", async () => {
    server();
    render(
      <AnnouncerProvider>
        <MemoryRouter
          initialEntries={["/collection?view=plants", ADD_PLANT_ADDRESS]}
          initialIndex={1}
        >
          <Probe />
          <LayerHost>
            <AddPlant {...longProps()} />
          </LayerHost>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    await landed();
    expect(liveRegionsSaying("ist angelegt").map((el) => el.textContent)).toEqual([
      expect.stringContaining("Fensterblatt"),
    ]);
  });

  it("US-QS-32 · SG-FORM-06 Abbrechen without input closes the sheet at once and drops the species; with input it asks first", async () => {
    server();
    const given = long();
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze anlegen" })).toBeNull(),
    );
    expect(address).not.toContain("sheet=new-plant");
    expect(given.onDismiss).toHaveBeenCalledOnce();
    expect(writes).toEqual([]);
    cleanup();
    server();
    const typed = long();
    await userEvent.type(await screen.findByLabelText("Kennzeichen (optional)"), "rot");
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    const question = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    expect(typed.onDismiss).not.toHaveBeenCalled();
    await userEvent.click(within(question).getByRole("button", { name: "Eingabe verwerfen" }));
    await waitFor(() => expect(typed.onDismiss).toHaveBeenCalledOnce());
    expect(writes).toEqual([]);
  });

  it("US-WUN-05 · P-10 a bought wish on its way is named in the sheet, with the control that drops the link", async () => {
    server();
    const onDrop = vi.fn();
    const name = "Monstera deliciosa";
    long({ wish: { title: `Fensterblatt (${name})`, name, german: "Fensterblatt", onDrop } });
    const sheet = await screen.findByRole("dialog", { name: "Pflanze anlegen" });
    const note = await within(sheet).findByText(byTextContent(/zum Wunsch „Fensterblatt \(/));
    expect(note.textContent).toContain("„Fensterblatt (Monstera deliciosa)“");
    // #2175 · SG-TYPE-06: the scientific part of the name is italic.
    expect(within(note).getByText(name).tagName).toBe("I");
    await userEvent.click(within(sheet).getByRole("button", { name: "Verknüpfung abbrechen" }));
    expect(onDrop).toHaveBeenCalledOnce();
  });

  it("US-QS-32 · SG-SHEET-07 the long form is for new input: its first field takes the focus when it comes in", async () => {
    server();
    long();
    const form = await screen.findByRole("form", { name: "Pflanze anlegen" });
    await waitFor(() =>
      expect(document.activeElement).toBe(within(form).getByLabelText(/^Kennzeichen/)),
    );
  });

  it("US-QS-32 the save drops the species at the app while the sheet leaves: the long form stays until the page of the new plant opens, with no flash of the quick flow", async () => {
    server();
    const Dropping = () => {
      const [species, setSpecies] = React.useState<typeof LONG_SPECIES | null>(LONG_SPECIES);
      return <AddPlant {...props} species={species} onCreated={() => setSpecies(null)} />;
    };
    hosted(<Dropping />);
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    await waitFor(() => expect(address).toContain("/collection/plant/e1"));
    expect(screen.queryByText("Schritt 1 von 2: Art wählen")).toBeNull();
  });
});

const LEGACY_ZONES = [
  { id: "z2", name: "Lampe 2", luxCeiling: 15000, ppfd: null, sortOrder: 2, daylight: false },
  { id: "z4", name: "Lampe 4", luxCeiling: 60000, ppfd: null, sortOrder: 4, daylight: false },
];

describe("US-ONB-01 the derived light need names its zone the plain way (US-QS-24, issue 897)", () => {
  it("US-ONB-01 a zone stored under the old name Lampe n reads Zone n in the light need", async () => {
    server(CARDS, LEGACY_ZONES);
    view();
    await toSave();
    await openMore();
    const field = await screen.findByRole("combobox", { name: "Lichtbedarf" });
    expect(within(field).getByRole("option", { name: /^Zone \d \(laut Art\)$/ })).toBeTruthy();
    expect(within(field).queryByText(/Lampe/)).toBeNull();
  });
});

describe("US-BES-18 the entry Aus Datei importieren sits where plants are added", () => {
  it("US-BES-18 the first step of Pflanze anlegen offers the import as a link to its page while the keeper switch is on", async () => {
    server();
    view();
    const link = await screen.findByRole("link", { name: "Aus Datei importieren" });
    expect(link.getAttribute("href")).toBe("/collection/import");
  });

  it("US-BES-18 with the keeper switch csv_import off the entry is hidden", async () => {
    server();
    hosted(
      <FeaturesProvider features={{ csv_import: false }}>
        <AddPlant {...props} />
      </FeaturesProvider>,
    );
    await screen.findByRole("heading", { name: "Pflanze anlegen" });
    expect(screen.queryByRole("link", { name: "Aus Datei importieren" })).toBeNull();
  });

  it("US-BES-18 the entry leaves the screen once a species is chosen, so the save step has one way on", async () => {
    server();
    view();
    await toSave();
    await screen.findByText("Schritt 2 von 2: Pflanze sichern");
    expect(screen.queryByRole("link", { name: "Aus Datei importieren" })).toBeNull();
  });
});

/** The save button of the step is usable once the zones and the plants of the species are read (US-QS-03). */
async function untilSaveEnabled() {
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Anlegen" }).getAttribute("aria-disabled"),
    ).toBeNull(),
  );
}

// A plant of the chosen species that the keeper already has (US-BES-03): one plant needs a marker from the second on.
const OWNED = [
  {
    id: "e5",
    name: "Monstera deliciosa",
    speciesId: "sp1",
    location: "Zuhause",
    caughtAt: "2026-02-01",
    marker: null,
  },
];
// The marker of the new plant is required by the server when none is sent and a plant of the species exists.
const noMarkerWhenOwned: Refuse = (body) =>
  body["marker"] === undefined ? { code: "specimen.marker_required" } : null;
const REFUSED_MARKER_TEXT =
  "Du hast schon eine Pflanze dieser Art. Gib der neuen ein Kennzeichen, damit du die Töpfe unterscheiden kannst.";
/** The client's own texts of the marker rule (collection's MARKER_MISSING and MARKERS_MISSING, F-0093). */
const CLIENT_MARKER_TEXT =
  "Gib ein Kennzeichen an, damit du die Töpfe dieser Art unterscheiden kannst.";
const MISSING_ANSWERS_TEXT = "Vergib zuerst alle fehlenden Kennzeichen, bevor du sicherst.";

describe("US-BES-03 · US-QS-15 the marker of a further plant in the short form (issue 1638)", () => {
  it("US-BES-03 · US-ONB-01 · US-QS-32 · Q-120 an owned species waits for the lazily loaded marker field, which starts empty with the example and one hint, and saves with the typed marker (issue 1638)", async () => {
    server(OWNED);
    view();
    await toSave();
    const marker = (await screen.findByLabelText("Kennzeichen")) as HTMLInputElement;
    expect(marker.value).toBe("");
    expect(marker.required).toBe(true);
    expect(marker.placeholder).toBe("z. B. Klammer oder rot");
    expect(screen.getAllByText("Unterscheidet deine Töpfe dieser Art.")).toHaveLength(1);
    expect(screen.queryByText(/Voreinstellung/)).toBeNull();
    await untilSaveEnabled();
    await userEvent.type(marker, "Fenster");
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({ marker: "Fenster" });
  });

  it("US-QS-32 · Q-120 no marker is preset, also when no plant of the species carries 'Klammer': the field stays empty and an unfilled field blocks the save", async () => {
    server([{ ...OWNED[0], marker: "Rot" }]);
    view();
    await toSave();
    const marker = (await screen.findByLabelText("Kennzeichen")) as HTMLInputElement;
    expect(marker.value).toBe("");
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect(await screen.findByText(CLIENT_MARKER_TEXT)).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it("US-BES-03 · US-ONB-01 a species the keeper does not own shows no marker field", async () => {
    server();
    view();
    await toSave();
    await screen.findByText("Schritt 2 von 2: Pflanze sichern");
    await untilSaveEnabled();
    expect(screen.queryByLabelText(/Kennzeichen/)).toBeNull();
  });

  it("US-QS-32 · US-BES-03 an empty marker is checked on send: the field shows its message and takes the focus, nothing is sent", async () => {
    server(OWNED, ZONES, LOCATIONS, noMarkerWhenOwned);
    view();
    await toSave();
    const marker = await screen.findByLabelText("Kennzeichen");
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect(await screen.findByText(CLIENT_MARKER_TEXT)).toBeTruthy();
    expect(marker.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(marker);
    expect(writes).toEqual([]);
    expect(address).not.toContain("sheet=plant-");
  });

  it("US-QS-32 · US-BES-03 a tap on save while the empty marker is focused: the marker takes the message and the focus, nothing is sent (issue 2216)", async () => {
    server(OWNED, ZONES, LOCATIONS, noMarkerWhenOwned);
    view();
    await toSave();
    const user = userEvent.setup();
    const marker = await screen.findByLabelText("Kennzeichen");
    await user.click(marker);
    await untilSaveEnabled();
    const save = screen.getByRole("button", { name: "Anlegen" });
    // The button stands in the top bar, above the fields: the message of the marker moves nothing under the finger (SG-SHEET-04).
    await user.pointer({ keys: "[MouseLeft>]", target: save });
    await user.pointer({ keys: "[/MouseLeft]", target: save });
    expect(await screen.findByText(CLIENT_MARKER_TEXT)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(marker));
    expect(writes).toEqual([]);
  });

  it("US-QS-32 · US-BES-03 the third plant checks its missing markers on send: the empty one takes the message and the focus", async () => {
    server([
      {
        id: "e5",
        name: "Alt",
        speciesId: "sp1",
        location: "Zuhause",
        caughtAt: "2026-02-01",
        marker: null,
      },
      {
        id: "e6",
        name: "Neu",
        speciesId: "sp1",
        location: "Balkon",
        caughtAt: "2026-03-01",
        marker: "Rot",
      },
    ]);
    view();
    await toSave();
    const answer = await screen.findByLabelText("Kennzeichen für „Alt“");
    await userEvent.type(screen.getByLabelText("Kennzeichen"), "Blau");
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect(await screen.findByText(MISSING_ANSWERS_TEXT)).toBeTruthy();
    expect(document.activeElement).toBe(answer);
    expect(writes).toEqual([]);
  });

  it("US-QS-15 · US-BES-03 a refused marker the form did not show appears, takes the focus, and the next save with it goes through", async () => {
    // The plants read before were stale: the server knows a plant of the species, the form does not.
    server(CARDS, ZONES, LOCATIONS, noMarkerWhenOwned);
    view();
    await toSave();
    await untilSaveEnabled();
    expect(screen.queryByLabelText("Kennzeichen")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    const marker = await screen.findByLabelText("Kennzeichen");
    expect(await screen.findByText(REFUSED_MARKER_TEXT)).toBeTruthy();
    expect(document.activeElement).toBe(marker);
    await userEvent.type(marker, "Blau");
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.at(-1)?.body).toMatchObject({ marker: "Blau" });
  });

  it("US-BES-03 · US-ONB-01 the third plant asks for the markers the other plants still miss", async () => {
    server([
      {
        id: "e5",
        name: "Alt",
        speciesId: "sp1",
        location: "Zuhause",
        caughtAt: "2026-02-01",
        marker: null,
      },
      {
        id: "e6",
        name: "Neu",
        speciesId: "sp1",
        location: "Balkon",
        caughtAt: "2026-03-01",
        marker: "Rot",
      },
    ]);
    view();
    await toSave();
    expect(await screen.findByLabelText("Kennzeichen für „Alt“")).toBeTruthy();
    expect(screen.getByLabelText("Kennzeichen")).toBeTruthy();
  });

  it("US-BES-03 · US-ONB-01 the answer for the plant still missing a marker is sent with the save (issue 1638)", async () => {
    server([
      {
        id: "e5",
        name: "Alt",
        speciesId: "sp1",
        location: "Zuhause",
        caughtAt: "2026-02-01",
        marker: null,
      },
      {
        id: "e6",
        name: "Neu",
        speciesId: "sp1",
        location: "Balkon",
        caughtAt: "2026-03-01",
        marker: "Rot",
      },
    ]);
    view();
    await toSave();
    await userEvent.type(await screen.findByLabelText("Kennzeichen für „Alt“"), "Gelb");
    await userEvent.type(screen.getByLabelText("Kennzeichen"), "Blau");
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({
      marker: "Blau",
      markers: [{ specimenId: "e5", marker: "Gelb" }],
    });
  });

  it("US-ONB-01 · US-BES-03 a save whose sign-in has ended shows the sign-in text and writes nothing (issue 1638)", async () => {
    server(OWNED);
    let signedIn = true;
    const endingToken = async () => (signedIn ? "tok" : undefined);
    hosted(<AddPlant {...props} token={endingToken} />);
    await toSave();
    await untilSaveEnabled();
    signedIn = false;
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect((await screen.findByRole("alert")).textContent?.length).toBeGreaterThan(0);
    expect(writes.find((w) => w.path === "/specimens")).toBeUndefined();
  });

  it("US-ONB-01 · US-BES-03 a refusal that is no marker problem is shown as text at the save (issue 1638)", async () => {
    server(CARDS, ZONES, LOCATIONS, () => ({ code: "server.error" }));
    view();
    await toSave();
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect((await screen.findByRole("alert")).textContent?.length).toBeGreaterThan(0);
    expect(address).not.toContain("sheet=plant-");
    expect(screen.queryByLabelText("Kennzeichen")).toBeNull();
  });

  it("US-QS-03 · P-10 a key conflict of the save of a further plant offers Hinweis schließen: it clears the note, returns the focus and frees the key", async () => {
    let refusals = 1;
    server(CARDS, ZONES, LOCATIONS, () =>
      refusals-- > 0 ? { code: "idempotency.key_conflict" } : null,
    );
    view();
    await toSave();
    await untilSaveEnabled();
    const save = () => screen.getByRole("button", { name: "Anlegen" });
    // By keyboard: a press with the pointer keeps the focus where it was (mousedown is held, issue 2216).
    save().focus();
    await userEvent.keyboard("{Enter}");
    const note = await screen.findByRole("alert");
    // The flow's create stays dismiss-only: "Änderung sichern" belongs to the plant create form (#2461).
    expect(within(note).queryByRole("button", { name: "Änderung sichern" })).toBeNull();
    await userEvent.click(within(note).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(save());
    await userEvent.click(save());
    await landed();
    const keys = writes.filter((w) => w.path === "/specimens").map((w) => w.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("US-ONB-01 · US-BES-03 Zurück keeps the marker the keeper typed when the second step comes back (issue 1638)", async () => {
    server(OWNED);
    view();
    await toSave();
    const marker = (await screen.findByLabelText("Kennzeichen")) as HTMLInputElement;
    await userEvent.type(marker, "Blau");
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    await userEvent.click(await screen.findByRole("button", { name: /Monstera deliciosa/ }));
    expect(((await screen.findByLabelText("Kennzeichen")) as HTMLInputElement).value).toBe("Blau");
  });

  it("US-ONB-01 · US-BES-03 a save without a chosen species writes nothing (issue 1638)", async () => {
    server();
    const { result } = renderHook(() => useFirstPlant("http://api", token));
    await result.current.save();
    expect(writes.find((w) => w.path === "/specimens")).toBeUndefined();
  });
});

/** The live regions of the page (polite, assertive, status or alert) whose text contains the word (issue 1612). */
function liveRegionsSaying(word: string) {
  return Array.from(
    document.querySelectorAll("[aria-live], [role='status'], [role='alert']"),
  ).filter((el) => el.textContent?.includes(word));
}

describe("US-ACC-03 · each step of a further plant is announced once (issue 1612)", () => {
  it("US-ACC-03 a step change names the step only in the focused heading, no live region repeats it", async () => {
    server();
    view();
    await toSave();
    const heading = await screen.findByRole("heading", {
      name: "Schritt 2 von 2: Pflanze sichern",
    });
    expect(document.activeElement).toBe(heading);
    expect(liveRegionsSaying("Schritt")).toEqual([]);
  });

  it("US-ACC-03 going back names the first step the same way, once, and the visible marker stays", async () => {
    server();
    view();
    await toSave();
    await userEvent.click(await screen.findByRole("button", { name: "Zurück" }));
    const heading = await screen.findByRole("heading", {
      name: "Schritt 1 von 2: Art wählen",
    });
    expect(document.activeElement).toBe(heading);
    expect(liveRegionsSaying("Schritt")).toEqual([]);
    expect(screen.getByText("Schritt 1 von 2: Art wählen")).toBeTruthy();
  });
});

const REASON = "Keine Verbindung. Deine Eingabe bleibt hier stehen.";

describe("US-ONB-01 · issue 2098 the zones of a further plant when the device is offline", () => {
  // The device starts offline; a test sets it online with `link.mockReturnValue(true)`.
  let link: MockInstance<() => boolean>;
  beforeEach(() => {
    link = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  });
  afterEach(() => link.mockRestore());

  it("US-ONB-01 offline, the default zones fail with the reason and a retry, never an empty list", async () => {
    server([], []);
    view();
    await toSave();
    expect(await screen.findByText(REASON)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    // Inert while the zones are missing, and not busy: the reason and its retry stand in the block (US-QS-03).
    const save = screen.getByRole("button", { name: "Anlegen" });
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(save.getAttribute("aria-busy")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Lichtbedarf" })).toBeNull();
    expect(writes.find((w) => w.path === "/light-zones/defaults")).toBeUndefined();
  });

  it("US-ONB-01 pressing Erneut versuchen online creates the zones and shows the select", async () => {
    // The server holds the defaults once the device is back: the retry creates them and reads them again.
    const pending: unknown[] = [];
    server([], pending);
    view();
    await toSave();
    await screen.findByText(REASON);
    pending.push(...ZONES);
    link.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await openMore();
    const select = await screen.findByRole("combobox", { name: "Lichtbedarf" });
    expect(within(select).getByRole("option", { name: "Zone 4" })).toBeTruthy();
    expect(writes.filter((w) => w.path === "/light-zones/defaults")).toHaveLength(1);
  });

  it("US-ONB-01 · US-BES-03 the species and the typed marker survive the retry of the zones", async () => {
    const pending: unknown[] = [];
    server(OWNED, pending);
    view();
    await toSave();
    await screen.findByText(REASON);
    const marker = (await screen.findByLabelText("Kennzeichen")) as HTMLInputElement;
    await userEvent.type(marker, "Blau");
    pending.push(...ZONES);
    link.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await openMore();
    await screen.findByRole("combobox", { name: "Lichtbedarf" });
    expect(((await screen.findByLabelText("Kennzeichen")) as HTMLInputElement).value).toBe("Blau");
    expect(screen.getByText("Monstera deliciosa", { selector: "i" })).toBeTruthy();
    await untilSaveEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await landed();
    expect(writes.find((w) => w.path === "/specimens")?.body).toMatchObject({ marker: "Blau" });
  });
});

describe("US-QS-30 'Anlegen' writes at once, so offline it is inactive (US-ONB-01)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline it says why under the bar and creates nothing; online it creates", async () => {
    server();
    view();
    await toSave();
    await untilSaveEnabled();
    const create = screen.getByRole("button", { name: "Anlegen" });
    goOffline();
    expectInactiveOffline(create);
    // The visible line under the bar; the button names the same sentence for assistive technology.
    expect(screen.getAllByRole("status").map((e) => e.textContent)).toContain(OFFLINE_REASON);
    await userEvent.click(create);
    expect(writes.filter((w) => w.path === "/specimens")).toEqual([]);
    goOnline();
    await userEvent.click(create);
    await landed();
  });
});
