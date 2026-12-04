// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { findCardButton } from "../../specimens/tests/plants-test-helpers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionPage } from "../../collection-page/collection-page";
import { EMPTY_DISTRIBUTION } from "../../insights/distribution-test-helpers";
import { setLightZone } from "../../specimens/model/specimens-api";
import { answerCardRead } from "../../specimens/tests/cards-fake";

// US-LIC-02 / US-BES-04: the own light zone of an EXISTING specimen is set, changed and cleared on its card.
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const zones = [
  { id: "z2", name: "Zone 2" },
  { id: "z3", name: "Zone 3" },
];
const card = (extra: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Bogenhanf",
  speciesId: "a1",
  marker: null,
  speciesName: "Bogenhanf",
  status: "plant",
  location: "Regal",
  lightZone: "Zone 2",
  lightZoneSource: "location",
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

/** Fake server: `POST /specimens/<id>/light-zone` is answered by `answer`, then the cards read as `after`. */
function fakeServer(state: {
  cards: SpecimenCard[];
  after?: SpecimenCard[];
  answer?: () => Promise<Response>;
  zonesFail?: boolean;
}) {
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
        const r = await (state.answer ?? (() => response(200, { id: "e1" })))();
        if (r.ok && state.after) state.cards = state.after;
        return r;
      }
      if (path === "/light-zones")
        return state.zonesFail ? response(500, {}) : response(200, { zones });
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      return answerCardRead(new URL(String(url)), state.cards) ?? response(404, {});
    }),
  );
  return posts;
}

// A result is said to the shared live region of the app shell (US-QS-32), so the page sits in its announcer.
const page = () => (
  <AnnouncerProvider>
    <MemoryRouter>
      <CollectionPage
        api="http://api"
        token={async () => "tok"}
        newSpecies={null}
        onSpeciesChoose={vi.fn()}
        onCompleted={vi.fn()}
      />
    </MemoryRouter>
  </AnnouncerProvider>
);
const open = async () => userEvent.click(await findCardButton("Lichtzone ändern: Bogenhanf"));
const select = async () => (await screen.findByLabelText("Eigene Lichtzone")) as HTMLSelectElement;
const save = () => userEvent.click(screen.getByRole("button", { name: "Lichtzone sichern" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-LIC-02 US-BES-04 client of the light zone API", () => {
  it("posts the zone ID, or null to clear, with a fresh repeat-guard key", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { id: "e 1" }));
    await setLightZone(
      "http://api",
      "tok",
      { id: "e 1", lightZoneId: null },
      { fetchFn: fetchFn, key: "test-key" },
    );
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/e%201/light-zone");
    expect(JSON.parse(String(init?.body))).toEqual({ lightZoneId: null });
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
  });
});

describe("US-LIC-02 US-BES-04 set the own light zone of an existing specimen", () => {
  it("US-LIC-02 offers the own zones plus 'derive', sets the chosen one and says what changed", async () => {
    const posts = fakeServer({
      cards: [card()],
      after: [card({ lightZone: "Zone 3", lightZoneSource: "specimen" })],
    });
    render(page());
    await open();
    expect(screen.getByRole("heading", { name: "Lichtzone ändern" })).toBeTruthy();
    const field = await select();
    await vi.waitFor(() => expect(within(field).getAllByRole("option")).toHaveLength(3));
    expect(field.value).toBe("");
    await userEvent.selectOptions(field, "z3");
    await save();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      path: "/specimens/e1/light-zone",
      body: { lightZoneId: "z3" },
    });
    expect(posts[0]?.key).toBeTruthy();
    expect(await screen.findByText(/„Bogenhanf“ ist jetzt „Zone 3“/)).toBeTruthy();
    // The save returns to the plant's layer on its tab Standort, where the zone shows (US-QS-32).
    expect(await screen.findByText(/Zone 3 \(von dir für diese Pflanze gesetzt\)/)).toBeTruthy();
  });

  it("US-LIC-02 starts at the current own zone", async () => {
    fakeServer({ cards: [card({ lightZone: "Zone 3", lightZoneSource: "specimen" })] });
    render(page());
    await open();
    await vi.waitFor(async () => expect((await select()).value).toBe("z3"));
  });

  it("US-LIC-02 clearing goes back to the derived zone and names it", async () => {
    const posts = fakeServer({
      cards: [card({ lightZone: "Zone 3", lightZoneSource: "specimen" })],
      after: [card({ lightZone: "Zone 2", lightZoneSource: "location" })],
    });
    render(page());
    await open();
    const field = await select();
    await vi.waitFor(() => expect(field.value).toBe("z3"));
    await userEvent.selectOptions(field, "");
    await save();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ lightZoneId: null });
    expect(
      await screen.findByText(/Es gilt wieder die abgeleitete Zone: Zone 2 \(vom Standort\)\./),
    ).toBeTruthy();
  });

  it("US-LIC-02 clearing with nothing derivable says so and what to do next (P-08, P-09)", async () => {
    fakeServer({
      cards: [card({ lightZone: "Zone 3", lightZoneSource: "specimen" })],
      after: [card({ lightZone: null, lightZoneSource: null })],
    });
    render(page());
    await open();
    const field = await select();
    await vi.waitFor(() => expect(field.value).toBe("z3"));
    await userEvent.selectOptions(field, "");
    await save();
    const text = (await screen.findByText(/Weise dem Standort eine Lichtzone zu/)).textContent;
    expect(text).toContain("unbekannt");
  });

  it("US-BES-04 a cutting keeps its cutting light and the message says when the zone applies", async () => {
    fakeServer({
      cards: [
        card({
          status: "cutting",
          lightZone: "Zone 1 · Stecklingslicht",
          lightZoneSource: "cutting",
          lightNeedUnknown: false,
        }),
      ],
    });
    render(page());
    await open();
    expect(screen.getByText(/Ein Steckling steht unter Stecklingslicht/)).toBeTruthy();
    const field = await select();
    await vi.waitFor(() => expect(within(field).getAllByRole("option")).toHaveLength(3));
    await userEvent.selectOptions(field, "z2");
    await save();
    expect(
      await screen.findByText(/Stecklingslicht; die Zone gilt, sobald du es eintopfst/),
    ).toBeTruthy();
  });

  it("US-LIC-02 a refusal stays in the form with its German text and nothing is reported as changed (P-10)", async () => {
    fakeServer({
      cards: [card()],
      answer: () =>
        response(404, {
          error: { code: "light_zone.not_found", text: "Diese Lichtzone gibt es nicht." },
        }),
    });
    render(page());
    await open();
    const field = await select();
    await vi.waitFor(() => expect(within(field).getAllByRole("option")).toHaveLength(3));
    await userEvent.selectOptions(field, "z3");
    await save();
    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Lichtzone ändern" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-LIC-02 zones that cannot be loaded are said so, not hidden (P-10)", async () => {
    fakeServer({ cards: [card()], zonesFail: true });
    render(page());
    await open();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Die Lichtzonen konnten nicht geladen werden",
    );
  });

  it("US-LIC-02 cancel goes back to the list without a request", async () => {
    const posts = fakeServer({ cards: [card()] });
    render(page());
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(await findCardButton("Lichtzone ändern: Bogenhanf")).toBeTruthy();
    expect(posts).toHaveLength(0);
  });
});

describe("US-QS-32 · SG-SHEET-09 the light-zone form is a modal sheet: the task is its title, the plant's name its first line", () => {
  it("US-QS-32 a dialog named after the task with Abbrechen in its top bar and the plant's name as its first line", async () => {
    fakeServer({ cards: [card()] });
    render(page());
    await open();
    const sheet = await screen.findByRole("dialog", { name: "Lichtzone ändern" });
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
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Lichtzone ändern" })).toBeNull(),
    );
  });
});
