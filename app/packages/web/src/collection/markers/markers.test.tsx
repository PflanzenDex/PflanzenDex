// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Species, SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { findCardButton } from "../specimens/tests/plants-test-helpers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionPage } from "../collection-page/collection-page";
import { EMPTY_DISTRIBUTION } from "../insights/distribution-test-helpers";
import { markSpecimen, createSpecimen } from "../specimens/model/specimens-api";
import { answerCardRead } from "../specimens/tests/cards-fake";
import { createPage } from "../specimens/create/create-plant/create-plant.test-helpers";
import {
  expectInactiveOffline,
  goOffline,
  goOnline,
  OFFLINE_REASON,
} from "@/shared/testing/network-state";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  germanName: "Bogenhanf",
} as Species;
const card = (
  id: string,
  marker: string | null,
  extra: Partial<SpecimenCard> = {},
): SpecimenCard => ({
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
  ...extra,
});

type Post = { path: string; body: Record<string, unknown>; key: string | undefined };

function fakeServer(cards: SpecimenCard[], answer?: () => Promise<Response>) {
  const posts: Post[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        posts.push({
          path,
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
          key: (init.headers as Record<string, string>)["Idempotency-Key"],
        });
        return answer ? answer() : response(200, { id: "e1", name: "x" });
      }
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      return answerCardRead(new URL(String(url)), cards) ?? response(404, {});
    }),
  );
  return posts;
}

// A result is said to the shared live region of the app shell (US-QS-32), so the page sits in its announcer.
const page = (extra: Partial<Parameters<typeof CollectionPage>[0]> = {}) => (
  <AnnouncerProvider>
    <MemoryRouter>
      <CollectionPage
        api="http://api"
        token={async () => "tok"}
        onSpeciesChoose={vi.fn()}
        {...extra}
      />
    </MemoryRouter>
  </AnnouncerProvider>
);
const apiError = (code: string, text: string) =>
  response(409, { error: { code, text, data: { name: "Bogenhanf", existing: [] } } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-03 client of the API", () => {
  it("marks a specimen with bearer token, marker and a fresh Idempotency-Key", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { id: "e 1", name: "x" }));
    const r = await markSpecimen(
      "http://api",
      "tok",
      { id: "e 1", marker: "rot" },
      { fetchFn: fetchFn, key: "test-key" },
    );
    expect(r.ok).toBe(true);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/e%201/marker");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ marker: "rot" });
    const header = init?.headers as Record<string, string>;
    expect(header["Authorization"]).toBe("Bearer tok");
    expect(header["Idempotency-Key"]).toBeTruthy();
  });

  it("creating passes the markers of existing specimens", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(201, { id: "e3", name: "x" }));
    await createSpecimen(
      "http://api",
      "tok",
      { speciesId: "a1", marker: "rot", markers: [{ specimenId: "e1", marker: "blau" }] },
      { fetchFn: fetchFn, key: "test-key" },
    );
    const body = JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ marker: "rot", markers: [{ specimenId: "e1", marker: "blau" }] });
  });
});

describe("US-BES-03 form: the marker of the 2nd and 3rd specimen", () => {
  it("1st specimen: the marker stays optional and empty", async () => {
    fakeServer([]);
    render(createPage(species));
    const field = await screen.findByLabelText("Kennzeichen (optional)");
    expect((field as HTMLInputElement).value).toBe("");
  });

  it("US-QS-32 · Q-120 the marker starts empty in the long form: the example 'z. B. Klammer oder rot' and one hint, for the 1st and the 2nd specimen alike", async () => {
    fakeServer([]);
    const first = render(createPage(species));
    const field = (await screen.findByLabelText("Kennzeichen (optional)")) as HTMLInputElement;
    expect(field.value).toBe("");
    expect(field.placeholder).toBe("z. B. Klammer oder rot");
    expect(screen.getAllByText("Unterscheidet deine Töpfe dieser Art.")).toHaveLength(1);
    expect(screen.queryByText(/Voreinstellung/)).toBeNull();
    expect(screen.queryByText(/Nur nötig, wenn du schon eine Pflanze/)).toBeNull();
    first.unmount();
    cleanup();
    fakeServer([card("e1", null)]);
    render(createPage(species));
    const second = (await screen.findByLabelText("Kennzeichen", {
      selector: "input",
    })) as HTMLInputElement;
    expect(second.value).toBe("");
    expect(second.placeholder).toBe("z. B. Klammer oder rot");
    expect(screen.getAllByText("Unterscheidet deine Töpfe dieser Art.")).toHaveLength(1);
    expect(screen.queryByText(/Voreinstellung/)).toBeNull();
  });

  it("2nd specimen: the marker is required and starts empty, freely typed (Q-120)", async () => {
    const posts = fakeServer([card("e1", null)]);
    render(createPage(species));
    const field = (await screen.findByLabelText("Kennzeichen", {
      selector: "input",
    })) as HTMLInputElement;
    expect(field.value).toBe("");
    expect(field.required).toBe(true);
    expect(screen.getByText("Name: Bogenhanf")).toBeTruthy();
    await userEvent.type(field, "rot");
    expect(screen.getByText("Name: Bogenhanf – rot")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toMatchObject({ speciesId: "a1", marker: "rot" });
    expect(posts[0]?.body["markers"]).toBeUndefined();
  });

  it("2nd specimen with an empty marker: not sent, the form says why (P-10)", async () => {
    const posts = fakeServer([card("e1", null)]);
    render(createPage(species));
    await screen.findByLabelText("Kennzeichen", { selector: "input" });
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Kennzeichen");
    expect(posts).toHaveLength(0);
  });

  it("US-QS-32 · Q-120 no preset is offered, whether or not a specimen already carries 'Klammer'", async () => {
    fakeServer([card("e1", null), card("e2", "Klammer")]);
    render(createPage(species));
    const field = (await screen.findByLabelText("Kennzeichen", {
      selector: "input",
    })) as HTMLInputElement;
    expect(field.value).toBe("");
  });

  it("from the 3rd on: asks for the missing marker of the plain specimen before saving", async () => {
    const posts = fakeServer([card("e1", null), card("e2", "Klammer")]);
    render(createPage(species));
    const missing = (await screen.findByLabelText(
      "Kennzeichen für „Bogenhanf“",
    )) as HTMLInputElement;
    expect(missing.required).toBe(true);
    await userEvent.type(screen.getByLabelText("Kennzeichen", { selector: "input" }), "rot");

    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    expect(posts).toHaveLength(0);
    expect((await screen.findByRole("alert")).textContent).toContain("fehlenden Kennzeichen");

    await userEvent.type(missing, "blau");
    expect(screen.getByText(/„Bogenhanf“ heißt dann „Bogenhanf – blau“/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toMatchObject({
      marker: "rot",
      markers: [{ specimenId: "e1", marker: "blau" }],
    });
  });

  it("an error of the server stays visible with its text", async () => {
    const posts = fakeServer([card("e1", null)], () =>
      apiError("specimen.marker_taken", "Dieses Kennzeichen gibt es bei dieser Art schon."),
    );
    render(createPage(species));
    await userEvent.type(
      await screen.findByLabelText("Kennzeichen", { selector: "input" }),
      "Klammer",
    );
    await userEvent.click(await screen.findByRole("button", { name: "Anlegen" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "gibt es bei dieser Art schon",
    );
    expect(posts).toHaveLength(1);
  });
});

describe("US-QS-32 · #1978 the sheet Kennzeichen ändern: one result line, one word, a short hint", () => {
  it("US-QS-32 · #1978 the sheet has one result line 'Wird zu: <Name – Kennzeichen>' with no frame and no lead, the example 'z. B. Klammer oder rot' and the hint", async () => {
    fakeServer([card("e1", null), card("e2", "Klammer")], () => response(200, { id: "e1" }));
    render(page());
    await userEvent.click(await findCardButton("Kennzeichen ändern: Bogenhanf"));
    const field = (await screen.findByLabelText("Kennzeichen", {
      selector: "input",
    })) as HTMLInputElement;
    expect(field.placeholder).toBe("z. B. Klammer oder rot");
    expect(screen.getByText("Unterscheidet deine Töpfe dieser Art.")).toBeTruthy();
    const line = screen.getByText(/^Wird zu: /);
    expect(line.className).not.toContain("border");
    // Secondary text, not a second heading (SG-LIST-04): the plant's name above it is the one emphasised line.
    expect(line.className).toContain("text-muted-foreground");
    expect(line.className).not.toContain("font-semibold");
    expect(screen.queryByText(/Nur der Name ändert sich/)).toBeNull();
    expect(screen.queryByText(/^Name: /)).toBeNull();
  });
});

describe("US-BES-03 rename: change the marker on the card", () => {
  const open = async () => {
    await userEvent.click(await findCardButton("Kennzeichen ändern: Bogenhanf"));
  };

  it("renames via the form, says the new name and reloads the list", async () => {
    const cards = [card("e1", null), card("e2", "Klammer")];
    const posts = fakeServer(cards, () => response(200, { id: "e1", name: "Bogenhanf – rot" }));
    render(page());
    await open();
    expect(await screen.findByRole("heading", { name: "Kennzeichen" })).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Kennzeichen", { selector: "input" }), "rot");
    expect(screen.getByText("Wird zu: Bogenhanf – rot")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Kennzeichen sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ path: "/specimens/e1/marker", body: { marker: "rot" } });
    expect(posts[0]?.key).toBeTruthy();
    expect(await screen.findByText(/„Bogenhanf“ heißt jetzt „Bogenhanf – rot“/)).toBeTruthy();
  });

  it("starts with the current marker", async () => {
    fakeServer([card("e2", "Klammer")]);
    render(page());
    await userEvent.click(await findCardButton("Kennzeichen ändern: Bogenhanf – Klammer"));
    expect(
      ((await screen.findByLabelText("Kennzeichen", { selector: "input" })) as HTMLInputElement)
        .value,
    ).toBe("Klammer");
  });

  it("US-BES-03 an unmarked plant saved empty stays unmarked, with nothing to take back", async () => {
    const posts = fakeServer([card("e1", null)], () =>
      response(200, { id: "e1", name: "Bogenhanf", marker: null }),
    );
    render(page());
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Kennzeichen sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Kennzeichen" })).toBeNull());
    expect(posts[0]?.body).toEqual({ marker: null });
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("a duplicate marker shows the server text, nothing is reported as changed", async () => {
    fakeServer([card("e1", null), card("e2", "Klammer")], () =>
      apiError("specimen.marker_taken", "Dieses Kennzeichen gibt es bei dieser Art schon."),
    );
    render(page());
    await open();
    await userEvent.type(screen.getByLabelText("Kennzeichen", { selector: "input" }), "klammer");
    await userEvent.click(screen.getByRole("button", { name: "Kennzeichen sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "gibt es bei dieser Art schon",
    );
    expect(screen.queryByText(/heißt jetzt/)).toBeNull();
  });

  it("cancel goes back to the list without a request", async () => {
    const posts = fakeServer([card("e1", null)]);
    render(page());
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(await findCardButton("Kennzeichen ändern: Bogenhanf")).toBeTruthy();
    expect(posts).toHaveLength(0);
  });

  it("US-QS-15 the heading may break a long word, so at a large text size it does not run past the edge (DS-61)", async () => {
    fakeServer([card("e1", null)]);
    render(page());
    await open();
    const heading = await screen.findByRole("heading", { name: "Kennzeichen" });
    // The title of the sheet stands in one line between the controls and moves to a row of its own that breaks a long word (US-QS-32).
    expect(heading.className).toContain("group-data-[title=below]/top-bar:break-words");
    expect(heading.className).toContain("group-data-[title=below]/top-bar:hyphens-auto");
  });
});

describe("US-QS-32 · SG-SHEET-09 the marker form is a modal sheet: the task is its title, the plant's name its first line", () => {
  it("US-QS-32 a dialog named after the task with Abbrechen in its top bar and the plant's name as its first line", async () => {
    fakeServer([card("e1", null)]);
    render(page());
    await userEvent.click(await findCardButton("Kennzeichen ändern: Bogenhanf"));
    const sheet = await screen.findByRole("dialog", { name: "Kennzeichen" });
    // A modal sheet with the task as its title (US-QS-32, SG-SHEET-09): no page header, no h1, no back chevron.
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    expect(sheet.querySelector("[data-page-header]")).toBeNull();
    expect(within(sheet).queryByRole("button", { name: /^Zurück zu / })).toBeNull();
    // The plant's name is the first line of the task.
    expect(within(sheet).getByText("Bogenhanf", { selector: "p" })).toBeTruthy();
    // Abbrechen is in the top bar, before the title's content, and closes the sheet (SG-SHEET-04).
    const cancel = within(sheet).getByRole("button", { name: "Abbrechen" });
    expect(cancel.closest("[data-top-bar-leading]")).not.toBeNull();
    await userEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Kennzeichen" })).toBeNull());
  });
});

/** A server that keeps the cards: a marker write renames its card, so the reload shows it. */
function markerServer(cards: SpecimenCard[], refuse?: (write: number) => Promise<Response> | null) {
  const posts: Post[] = fakeServer(cards, () => {
    const refusal = refuse?.(posts.length);
    if (refusal) return refusal;
    const { path, body } = posts.at(-1) as Post;
    const id = path.split("/")[2] ?? "";
    const next = card(id, body["marker"] as string | null);
    cards[cards.findIndex((c) => c.id === id)] = next;
    return response(200, { id, name: next.name, marker: next.marker });
  });
  return posts;
}

const TAKEN = "„Bogenhanf“ gibt es schon. Gib dieser Pflanze ein Kennzeichen.";
const nameTaken = () => apiError("specimen.name_taken", "Diesen Namen gibt es schon.");

/** Opens the form of the plant `name`, empties or fills the field and saves. */
async function saveMarker(name: string, marker: string) {
  await userEvent.click(await findCardButton(`Kennzeichen ändern: ${name}`));
  const field = await screen.findByLabelText("Kennzeichen", { selector: "input" });
  await userEvent.clear(field);
  if (marker) await userEvent.type(field, marker);
  await userEvent.click(screen.getByRole("button", { name: "Kennzeichen sichern" }));
}

/** The one undo in the title row of the plant page. */
const undoOf = (name: string) => screen.findByRole("button", { name: `Rückgängig: ${name}` });

describe("US-BES-03 emptying a marker (issue 2844)", () => {
  it("US-BES-03 saves an emptied field as no marker: the result line follows it and the plant takes the species name", async () => {
    const posts = markerServer([card("e2", "Klammer")]);
    render(page());
    await userEvent.click(await findCardButton("Kennzeichen ändern: Bogenhanf – Klammer"));
    await userEvent.clear(await screen.findByLabelText("Kennzeichen", { selector: "input" }));
    expect(screen.getByText("Wird zu: Bogenhanf")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Kennzeichen sichern" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Bogenhanf" })).toBeTruthy();
    expect(posts.map((p) => p.body)).toEqual([{ marker: null }]);
    expect(await screen.findByText(/„Bogenhanf – Klammer“ heißt jetzt „Bogenhanf“/)).toBeTruthy();
  });

  it("US-BES-03 refuses it at the field before the save where another plant of the species has the name", async () => {
    const posts = markerServer([card("e1", null), card("e2", "Klammer")]);
    render(page());
    await userEvent.click(await findCardButton("Kennzeichen ändern: Bogenhanf – Klammer"));
    await vi.waitFor(() =>
      expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes("species=a1"))).toBe(
        true,
      ),
    );
    const field = await screen.findByLabelText("Kennzeichen", { selector: "input" });
    await userEvent.clear(field);
    await userEvent.click(screen.getByRole("button", { name: "Kennzeichen sichern" }));
    expect(await screen.findByText(TAKEN)).toBeTruthy();
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(posts).toHaveLength(0);
  });

  it("US-BES-03 shows the same text at the field when the server finds the clash (an archived plant)", async () => {
    const posts = markerServer([card("e2", "Klammer")], nameTaken);
    render(page());
    await saveMarker("Bogenhanf – Klammer", "");
    expect(await screen.findByText(TAKEN)).toBeTruthy();
    expect(
      screen.getByLabelText("Kennzeichen", { selector: "input" }).getAttribute("aria-invalid"),
    ).toBe("true");
    expect(screen.queryByText("Diesen Namen gibt es schon.")).toBeNull();
    expect(posts).toHaveLength(1);
  });
});

describe("US-BES-03 undo of a marker save in the title row (SG-FEED-03, issue 2844)", () => {
  it("US-BES-03 'Rückgängig' stands before 'Mehr' and writes the old marker back", async () => {
    const posts = markerServer([card("e2", "Klammer")]);
    render(page());
    await saveMarker("Bogenhanf – Klammer", "rot");
    const undo = await undoOf("Bogenhanf – rot");
    const menu = screen.getByRole("button", { name: "Mehr" });
    expect(undo.closest("[data-page-header]")).toBe(menu.closest("[data-page-header]"));
    expect(undo.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(undo);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Bogenhanf – Klammer" }),
    ).toBeTruthy();
    expect(posts.map((p) => p.body)).toEqual([{ marker: "rot" }, { marker: "Klammer" }]);
    expect(posts[1]?.key).not.toBe(posts[0]?.key);
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-BES-03 the undo of a first marker writes none, and the focus it held goes to 'Mehr'", async () => {
    const posts = markerServer([card("e1", null)]);
    render(page());
    await saveMarker("Bogenhanf", "rot");
    (await undoOf("Bogenhanf – rot")).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { level: 1, name: "Bogenhanf" })).toBeTruthy();
    expect(posts[1]?.body).toEqual({ marker: null });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mehr" })),
    );
  });

  it("US-BES-03 a refused undo says why on the page and keeps the offer (P-10)", async () => {
    markerServer([card("e1", null)], (write) => (write === 2 ? nameTaken() : null));
    render(page());
    await saveMarker("Bogenhanf", "rot");
    await userEvent.click(await undoOf("Bogenhanf – rot"));
    const notice = await screen.findByRole("alert");
    expect(notice.textContent).toContain("Das Rückgängigmachen hat nicht geklappt.");
    expect(await undoOf("Bogenhanf – rot")).toBeTruthy();
  });
});

describe("US-QS-30 the undo of a marker save writes at once (US-BES-03)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline 'Rückgängig' says why once on the page and sends nothing; online it is active", async () => {
    const posts = markerServer([card("e2", "Klammer")]);
    render(page());
    await saveMarker("Bogenhanf – Klammer", "rot");
    const undo = await undoOf("Bogenhanf – rot");
    goOffline();
    expectInactiveOffline(undo);
    expect(screen.getAllByText(OFFLINE_REASON)).toHaveLength(1);
    await userEvent.click(undo);
    expect(posts).toHaveLength(1);
    goOnline();
    expect(undo.hasAttribute("aria-disabled")).toBe(false);
  });
});
