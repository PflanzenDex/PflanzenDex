// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { currentTimeZone } from "../../../shared/data";
import { localToday, type Species, type SpecimenCard } from "@pflanzendex/core";
import { showDateText } from "@/shared/ui/input.date-field";
import { MemoryRouter } from "react-router";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { findCardButton, openPlant } from "./plants-test-helpers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionPage } from "../../collection-page/collection-page";
import { answerCardRead } from "./cards-fake";
import { createPage } from "../create/create-plant/create-plant.test-helpers";
import { EMPTY_DISTRIBUTION } from "../../insights/distribution-test-helpers";
import { createSpecimen, repotSpecimen } from "../model/specimens-api";

// US-BES-04: create a cutting and repot it in the UI (jsdom, server simulated).
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  germanName: "Bogenhanf",
} as Species;
const card = (id: string, name: string, status: SpecimenCard["status"]): SpecimenCard => ({
  id,
  name,
  speciesId: "other",
  marker: null,
  speciesName: "Bogenhanf",
  status,
  location: null,
  lightZone: status === "cutting" ? "Lampe 1" : null,
  lightZoneSource: status === "cutting" ? "cutting" : null,
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
});

type Post = { path: string; body: Record<string, unknown>; key: string | undefined };
function fakeServer(opts: { repotError?: Response } = {}) {
  const cards = [card("e1", "Ableger", "cutting"), card("e2", "Alte Pflanze", "plant")];
  const posts: Post[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({
        path,
        body,
        key: (init.headers as Record<string, string>)["Idempotency-Key"],
      });
      if (path.endsWith("/repot")) {
        if (opts.repotError) return opts.repotError.clone();
        const k = cards.find((x) => x.id === path.split("/")[2]);
        if (k)
          cards[cards.indexOf(k)] = {
            ...k,
            status: "plant",
            lightZone: null,
            lightZoneSource: null,
            lightNeedUnknown: false,
          };
      }
      return response(201, { id: "new", name: "Bogenhanf", locationId: null, status: "cutting" });
    }
    if (path === "/locations") return response(200, { locations: [] });
    if (path === "/specimens/archived") return response(200, { archived: [] });
    if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
    return answerCardRead(new URL(String(url)), cards) ?? response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return { posts };
}
// A result is said to the shared live region of the app shell (US-QS-32), so the page sits in its announcer.
const page = () => (
  <AnnouncerProvider>
    <MemoryRouter>
      <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
    </MemoryRouter>
  </AnnouncerProvider>
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-04 client of the specimen API", () => {
  it("US-BES-04: creates a cutting with a status", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(201, { id: "e1" }));
    await createSpecimen(
      "http://api",
      "tok",
      { speciesId: "a1", status: "cutting" },
      { fetchFn: fetchFn, key: "test-key" },
    );
    const [, init] = fetchFn.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toMatchObject({ speciesId: "a1", status: "cutting" });
  });

  it("US-BES-04: repots with a bearer token and a fresh Idempotency-Key", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { id: "e1", status: "plant" }));
    const r = await repotSpecimen(
      "http://api",
      "tok",
      { id: "e1" },
      { fetchFn: fetchFn, key: "test-key" },
    );
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/e1/repot");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
    expect(r).toMatchObject({ ok: true, value: { status: "plant" } });
  });

  it("US-BES-04: a server error stays an error with a code (P-10)", async () => {
    const error = { code: "specimen.not_a_cutting", text: "Kein Steckling." };
    const fetchFn = vi.fn<typeof fetch>(async () => response(409, { error }));
    expect(
      await repotSpecimen("http://api", "tok", { id: "e1" }, { fetchFn: fetchFn, key: "test-key" }),
    ).toMatchObject({
      ok: false,
      error: { code: "specimen.not_a_cutting" },
    });
  });
  it("US-BES-04: a chosen date goes with the time zone; without one the date stays out (older clients)", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { id: "e1", status: "plant" }));
    await repotSpecimen(
      "http://api",
      "tok",
      { id: "e1", date: "2026-10-01" },
      { fetchFn: fetchFn, key: "test-key" },
    );
    const [, init] = fetchFn.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body["date"]).toBe("2026-10-01");
    expect(body["timeZone"]).toBeTruthy();
    await repotSpecimen("http://api", "tok", { id: "e1" }, { fetchFn: fetchFn, key: "test-key" });
    const [, plain] = fetchFn.mock.calls[1] ?? [];
    expect(JSON.parse(String(plain?.body))).not.toHaveProperty("date");
  });
});

describe("US-BES-04 create a cutting in the form", () => {
  it("US-BES-04: without the tick it is a plant, the tick sends status cutting", async () => {
    const { posts } = fakeServer();
    render(createPage(species));
    const tick = await screen.findByRole("checkbox", { name: /Das ist ein Steckling/ });
    expect((tick as HTMLInputElement).checked).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).not.toHaveProperty("status");
    await userEvent.click(tick);
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]?.body["status"]).toBe("cutting");
  });

  it("US-BES-04: the tick sits inside its label, and the label row is the 44 px tap target (issue 292)", async () => {
    fakeServer();
    render(createPage(species));
    const tick = await screen.findByRole("checkbox", { name: /Das ist ein Steckling/ });
    const row = tick.closest("label");
    expect(row?.className).toContain("min-h-[44px]");
    // Tapping the text toggles the box: the whole row is the target, not only the 24 px box.
    await userEvent.click(screen.getByText("Das ist ein Steckling"));
    expect((tick as HTMLInputElement).checked).toBe(true);
  });

  it("US-BES-04: the form explains what a cutting means (P-09)", async () => {
    fakeServer();
    render(createPage(species));
    const hint = (await screen.findByText(/Stecklingslicht/)).textContent;
    expect(hint).toContain("Phasen");
    expect(hint).toContain("Lichtverteilung");
  });
});

describe("US-BES-04 repotted on the card", () => {
  it("US-BES-04: only a cutting has 'Eintopfen eintragen'", async () => {
    fakeServer();
    render(page());
    expect(await findCardButton("Eintopfen eintragen: Ableger")).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    await openPlant("Alte Pflanze");
    expect(await findCardButton("Pflanze archivieren: Alte Pflanze")).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Eintopfen eintragen" })).toBeNull();
  });

  it("US-BES-04: tapping Eintopfen eintragen changes nothing until Sichern, Abbrechen changes nothing either", async () => {
    const { posts } = fakeServer();
    render(page());
    await userEvent.click(await findCardButton("Eintopfen eintragen: Ableger"));
    expect(await screen.findByRole("heading", { name: "Steckling eintopfen" })).toBeTruthy();
    expect(posts).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    await vi.waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Steckling eintopfen" })).toBeNull(),
    );
    expect(posts).toHaveLength(0);
    expect(await findCardButton("Eintopfen eintragen: Ableger")).toBeTruthy();
  });

  it("US-BES-04: the date of the form is preset to the keeper's local today (NFR-08)", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await findCardButton("Eintopfen eintragen: Ableger"));
    const today = localToday(new Date(), currentTimeZone());
    expect(((await screen.findByLabelText("Eingetopft am")) as HTMLInputElement).value).toBe(
      showDateText(today),
    );
  });

  it("US-BES-04: Sichern repots with the chosen date, reloads and says what happens next (P-09)", async () => {
    const { posts } = fakeServer();
    render(page());
    await userEvent.click(await findCardButton("Eintopfen eintragen: Ableger"));
    fireEvent.change(await screen.findByLabelText("Eingetopft am"), {
      target: { value: "2026-10-01" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ path: "/specimens/e1/repot", body: { date: "2026-10-01" } });
    expect(posts[0]?.key).toBeTruthy();
    const toast = await screen.findByText(/„Ableger“ ist eingetopft/);
    expect(toast.textContent).toContain("Lichtzone");
    await vi.waitFor(() =>
      expect(screen.queryByRole("menuitem", { name: "Eintopfen eintragen" })).toBeNull(),
    );
  });

  it("US-BES-04: a date in the future is refused on the date field and nothing is written (P-10)", async () => {
    fakeServer({
      repotError: new Response(
        JSON.stringify({
          error: {
            code: "specimen.repotted_in_future",
            text: "Zukunft.",
            details: [{ field: "date", code: "specimen.repotted_in_future" }],
          },
        }),
        { status: 400 },
      ),
    });
    render(page());
    await userEvent.click(await findCardButton("Eintopfen eintragen: Ableger"));
    fireEvent.change(await screen.findByLabelText("Eingetopft am"), {
      target: { value: "2026-12-24" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    expect(await screen.findByText(/liegt in der Zukunft/)).toBeTruthy();
    expect(screen.getByLabelText("Eingetopft am").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("heading", { name: "Steckling eintopfen" })).toBeTruthy();
  });

  it("US-BES-04: a day before the catch date is refused on the date field and nothing is written (P-10)", async () => {
    fakeServer({
      repotError: new Response(
        JSON.stringify({
          error: {
            code: "specimen.repotted_before_caught",
            text: "Vor dem Fangdatum.",
            details: [{ field: "date", code: "specimen.repotted_before_caught" }],
          },
        }),
        { status: 400 },
      ),
    });
    render(page());
    await userEvent.click(await findCardButton("Eintopfen eintragen: Ableger"));
    fireEvent.change(await screen.findByLabelText("Eingetopft am"), {
      target: { value: "2026-08-31" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    expect(await screen.findByText(/liegt vor dem Fangdatum/)).toBeTruthy();
    expect(screen.getByLabelText("Eingetopft am").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("heading", { name: "Steckling eintopfen" })).toBeTruthy();
  });

  it("US-BES-04: when repotting fails the form stays and the German text of the code is shown (P-10)", async () => {
    fakeServer({
      repotError: new Response(
        JSON.stringify({
          error: { code: "specimen.not_a_cutting", text: "Diese Pflanze ist kein Steckling." },
        }),
        { status: 409 },
      ),
    });
    render(page());
    await userEvent.click(await findCardButton("Eintopfen eintragen: Ableger"));
    await userEvent.click(await screen.findByRole("button", { name: "Sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("kein Steckling");
    expect(screen.getByRole("heading", { name: "Steckling eintopfen" })).toBeTruthy();
  });
});
