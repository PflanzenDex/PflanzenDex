// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import {
  MemoryRouter,
  useLocation,
  useNavigate,
  useNavigationType,
  type NavigateFunction,
} from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CollectionPage } from "../../../../collection-page/collection-page";
import { EMPTY_DISTRIBUTION } from "../../../../insights/distribution-test-helpers";
import { openPlant, plantPage } from "../../../../specimens/tests/plants-test-helpers";
import { filledIn, isTinted } from "@/shared/ui/button.roles";
import { answerCardRead } from "../../../../specimens/tests/cards-fake";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { expectQuietLoadingLine } from "@/shared/testing/quiet-loading-line";
import { NotesSkeleton } from "./plant-notes.skeleton";

// US-BES-18: the private notes of a specimen, through the page of the plant, the page of the notes and the sheet with
// their form (US-QS-32, FX-41.2; what the keeper sees). The fake server keeps the notes between the reads and the writes, as the API does.
beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

const card = (extra: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Bogenhanf",
  speciesId: "a1",
  marker: null,
  speciesName: "Dracaena trifasciata",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
  ...extra,
});

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const NOTE = "Nur morgens gießen, nie im Wasser stehen lassen.";
const LONG = `${"Ableger im Frühjahr teilen und in Erde mit Perlit setzen. ".repeat(8)}Ende.`;

type Post = { path: string; body: Record<string, unknown> };

/**
 * The API of the plant with its notes: the detail (`GET /specimens/e1`) and the write (`POST /specimens/e1/notes`).
 * `refuse` answers the write with an error instead; `network` makes the write fail before it is answered.
 */
function fakeServer(
  opt: {
    notes?: string | null;
    refuse?: { status: number; body: unknown };
    network?: boolean;
    detailFails?: boolean;
    /** The read of the detail waits for this (a slow load) until the test lets it go. */
    hold?: Promise<void>;
  } = {},
) {
  let notes: string | null = opt.notes ?? null;
  const posts: Post[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const path = u.pathname;
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        posts.push({ path, body });
        if (opt.network) throw new TypeError("Failed to fetch");
        if (opt.refuse) return json(opt.refuse.status, opt.refuse.body);
        const text = typeof body["notes"] === "string" ? body["notes"].trim() : "";
        notes = text === "" ? null : text;
        return json(200, { id: "e1", notes });
      }
      if (path === "/specimens/e1") {
        await opt.hold;
        return opt.detailFails
          ? json(500, { error: { code: "system.unexpected", text: "Unerwartet." } })
          : json(200, { id: "e1", notes });
      }
      if (path === "/locations") return json(200, { locations: [] });
      if (path === "/specimens/archived") return json(200, { archived: [] });
      if (path === "/specimens/distribution") return json(200, EMPTY_DISTRIBUTION);
      return answerCardRead(u, [card()]) ?? json(404, {});
    }),
  );
  return posts;
}

const page = () => (
  <AnnouncerProvider>
    <MemoryRouter>
      <Route />
      <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
    </MemoryRouter>
  </AnnouncerProvider>
);

/** What the shared live region says: the one place a result of a write is said (SG-FEED-04). */
const said = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";

/** The page of the plant, open on its overview. */
async function overview() {
  await openPlant("Bogenhanf");
  return plantPage("Bogenhanf");
}

/** The notes of the plant: the page "Notizen", pushed from the overview. */
async function notesPage() {
  const plant = await overview();
  await userEvent.click(within(plant).getByRole("link", { name: "Notizen" }));
  const heading = await screen.findByRole("heading", { level: 1, name: "Notizen" });
  return heading.closest("section") as HTMLElement;
}

/** The form of the notes: the sheet over the notes page, opened by the filled action in its bar. */
async function notesForm(action: string) {
  const notes = await notesPage();
  await userEvent.click(await within(notes).findByRole("button", { name: action }));
  const sheet = await screen.findByRole("dialog", { name: "Notizen" });
  return {
    notes,
    sheet,
    field: within(sheet).getByLabelText("Notizen") as HTMLTextAreaElement,
    save: within(sheet).getByRole("button", { name: "Notiz sichern" }),
  };
}

const detailReads = () =>
  vi.mocked(fetch).mock.calls.filter(([url]) => new URL(String(url)).pathname === "/specimens/e1");

describe("US-BES-18 · US-QS-32 the plant page opens the private notes as a page of their own", () => {
  it("US-BES-18 the overview offers the notes as a button and reads them only when their page opens (US-QS-15)", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const plant = await overview();
    expect(within(plant).getByRole("link", { name: "Notizen" })).toBeTruthy();
    expect(within(plant).queryByText(NOTE)).toBeNull();
    expect(detailReads()).toEqual([]);
  });

  it("US-BES-18 the page shows the notes the keeper wrote, read from the own detail", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const notes = await notesPage();
    expect(await within(notes).findByText(NOTE)).toBeTruthy();
    expect(within(notes).getByRole("button", { name: "Notiz bearbeiten" })).toBeTruthy();
  });

  it("US-BES-18 · US-QS-32 the page has one h1, the chevron back to the plant and no dialog", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const notes = await notesPage();
    await within(notes).findByText(NOTE);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(within(notes).getByRole("button", { name: "Zurück zu Bogenhanf" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-BES-18 without a note the page says what to do and that only the keeper sees the note (P-09)", async () => {
    fakeServer();
    render(page());
    const notes = await notesPage();
    expect(await within(notes).findByText(/Noch keine Notiz/)).toBeTruthy();
    expect(within(notes).getByText(/Nur du siehst sie/)).toBeTruthy();
    expect(within(notes).getByRole("button", { name: "Notiz schreiben" })).toBeTruthy();
  });

  it("US-QS-32 · SG-STATE-01 · #1889 the empty page is one line 'Noch keine Notiz.' and one tinted action; the filled action of the bar is not shown a second time", async () => {
    fakeServer();
    render(page());
    const notes = await notesPage();
    const line = await within(notes).findByText("Noch keine Notiz.");
    const action = within(notes).getByRole("button", { name: "Notiz schreiben" });
    expect(isTinted(action)).toBe(true);
    expect(line.parentElement?.contains(action)).toBe(true);
    expect(within(notes).getAllByRole("button", { name: "Notiz schreiben" })).toHaveLength(1);
    expect(filledIn(notes)).toEqual([]);
    // The line is the whole of the empty section: no second sentence about what to write.
    expect(line.textContent).toBe("Noch keine Notiz.");
  });

  it("US-QS-32 · SG-STATE-01 with a note the bar holds the one filled action 'Notiz bearbeiten' and no empty section shows", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const notes = await notesPage();
    await within(notes).findByText(NOTE);
    expect(filledIn(notes).map((b) => b.textContent)).toEqual(["Notiz bearbeiten"]);
    expect(within(notes).queryByText("Noch keine Notiz.")).toBeNull();
  });

  it("US-QS-32 · SG-FORM-01 · m2 the field of the sheet is named 'Notizen' for assistive technology only: a visible label would repeat the title directly above it", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const { sheet, field } = await notesForm("Notiz bearbeiten");
    const label = within(sheet).getByText("Notizen", { selector: "label" });
    expect(label.className.split(" ")).toContain("sr-only");
    expect(field.labels?.[0]).toBe(label);
    expect(within(sheet).getByRole("heading", { name: "Notizen" })).toBeTruthy();
  });

  it("US-QS-32 · SG-COPY-03 · #1889 the sheet and its field read 'Notizen' like the page and its row: one thing, one name", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const { sheet, field } = await notesForm("Notiz bearbeiten");
    expect(screen.queryByRole("heading", { level: 1, name: "Notiz" })).toBeNull();
    expect(within(sheet).getByLabelText("Notizen")).toBe(field);
    expect(within(sheet).getByRole("button", { name: "Notiz sichern" })).toBeTruthy();
  });

  it("US-BES-18 a long note shows in whole", async () => {
    fakeServer({ notes: LONG });
    render(page());
    const notes = await notesPage();
    expect(await within(notes).findByText(LONG.trim())).toBeTruthy();
  });

  it("US-BES-18 when the notes cannot be read the page says so and offers no write (P-10)", async () => {
    fakeServer({ detailFails: true });
    render(page());
    const notes = await notesPage();
    expect(await within(notes).findByRole("alert")).toBeTruthy();
    expect(within(notes).queryByText(/Noch keine Notiz/)).toBeNull();
    expect(within(notes).queryByRole("button", { name: "Notiz schreiben" })).toBeNull();
  });

  it("US-BES-18 · SG-TYPE-02 the note the keeper wrote is Body (16 px, text-base), not Subheadline; the empty line is the one of the shared empty section", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const notes = await notesPage();
    const text = await within(notes).findByText(NOTE);
    expect(text.closest(".text-sm")).toBeNull();
  });

  it("US-BES-18 · SG-NAV-05 the chevron and system Back go back to the plant, which shows again", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const notes = await notesPage();
    await within(notes).findByText(NOTE);
    await userEvent.click(within(notes).getByRole("button", { name: "Zurück zu Bogenhanf" }));
    const plant = await plantPage("Bogenhanf");
    expect(within(plant).getByRole("link", { name: "Notizen" })).toBeTruthy();
    expect(route.search).not.toContain("page=notes");
    // The page was pushed from the plant's page and says so, so the chevron is one step back, not a new entry (SG-NAV-05).
    expect(route.type).toBe("POP");
  });
});

describe("US-BES-18 change the notes in their sheet over the notes page", () => {
  it("US-BES-18 the form is labelled and takes the focus; saving closes the sheet, sends the text, shows it and says what changed (P-09)", async () => {
    const posts = fakeServer();
    render(page());
    const { notes, sheet, field, save } = await notesForm("Notiz schreiben");
    expect(field.tagName).toBe("TEXTAREA");
    expect(document.activeElement).toBe(field);
    await userEvent.type(field, NOTE);
    await userEvent.click(save);
    expect(posts).toEqual([{ path: "/specimens/e1/notes", body: { notes: NOTE } }]);
    await waitFor(() => expect(said()).toContain("Die Notiz zu „Bogenhanf“ ist gesichert."));
    await waitFor(() => expect(sheet.isConnected).toBe(false));
    expect(within(notes).getByText(NOTE)).toBeTruthy();
    // The saved text shows in place and the shared live region says it: the page has no status line of its own (SG-FEED-02).
    expect(within(notes).queryByRole("status")).toBeNull();
    expect(within(notes).queryByText("Die Notiz zu „Bogenhanf“ ist gesichert.")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(notes).getByRole("button", { name: "Notiz bearbeiten" }),
      ),
    );
  });

  it("US-BES-18 the saved note is shown again when the page is opened next", async () => {
    fakeServer();
    render(page());
    const { notes, sheet, field, save } = await notesForm("Notiz schreiben");
    await userEvent.type(field, NOTE);
    await userEvent.click(save);
    await waitFor(() => expect(said()).toContain("Die Notiz zu „Bogenhanf“ ist gesichert."));
    // The sheet is gone before the chevron is used: while it closes, the page behind it is not operable.
    await waitFor(() => expect(sheet.isConnected).toBe(false));
    await userEvent.click(within(notes).getByRole("button", { name: "Zurück zu Bogenhanf" }));
    // The old notes page is gone before the plant is looked for: the page opened next is a new one, read again (US-BES-18).
    await waitFor(() => expect(notes.isConnected).toBe(false));
    const plant = await plantPage("Bogenhanf");
    await userEvent.click(within(plant).getByRole("link", { name: "Notizen" }));
    const again = (await screen.findByRole("heading", { level: 1, name: "Notizen" })).closest(
      "section",
    ) as HTMLElement;
    expect(again).not.toBe(notes);
    expect(await within(again).findByText(NOTE)).toBeTruthy();
  });

  it("US-BES-18 an empty text clears the note: an empty text is sent and the page says it was removed", async () => {
    const posts = fakeServer({ notes: NOTE });
    render(page());
    const { notes, field, save } = await notesForm("Notiz bearbeiten");
    expect(field.value).toBe(NOTE);
    await userEvent.clear(field);
    await userEvent.click(save);
    expect(posts).toEqual([{ path: "/specimens/e1/notes", body: { notes: "" } }]);
    await waitFor(() => expect(said()).toContain("Die Notiz zu „Bogenhanf“ ist entfernt."));
    expect(await within(notes).findByText(/Noch keine Notiz/)).toBeTruthy();
  });

  it("US-BES-18 cancelling writes nothing and shows the notes as they were; typed text asks first (US-QS-32)", async () => {
    const posts = fakeServer({ notes: NOTE });
    render(page());
    const { notes, sheet, field } = await notesForm("Notiz bearbeiten");
    await userEvent.type(field, " Anders.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Abbrechen" }));
    const question = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await userEvent.click(within(question).getByRole("button", { name: "Eingabe verwerfen" }));
    expect(posts).toEqual([]);
    expect(within(notes).getByText(NOTE)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(notes).getByRole("button", { name: "Notiz bearbeiten" }),
      ),
    );
  });

  it("US-QS-32 Escape with a changed note asks, and Weiter bearbeiten keeps the text in the sheet", async () => {
    fakeServer({ notes: NOTE });
    render(page());
    const { sheet, field } = await notesForm("Notiz bearbeiten");
    await userEvent.type(field, " Anders.");
    await userEvent.keyboard("{Escape}");
    const question = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await userEvent.click(within(question).getByRole("button", { name: "Weiter bearbeiten" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull(),
    );
    expect((within(sheet).getByLabelText("Notizen") as HTMLTextAreaElement).value).toBe(
      `${NOTE} Anders.`,
    );
  });

  it("US-BES-18 a refused save marks the field and keeps the text (P-10)", async () => {
    fakeServer({
      refuse: {
        status: 400,
        body: {
          error: { code: "input.invalid", details: [{ field: "notes", code: "input.invalid" }] },
        },
      },
    });
    render(page());
    const { sheet, field, save } = await notesForm("Notiz schreiben");
    await userEvent.type(field, NOTE);
    await userEvent.click(save);
    // The refusal names the field and shows the German text of its code (FR-QG-11): the text is not the hint of the field.
    expect(
      await within(sheet).findByText(
        "Die Eingabe ist ungültig. Bitte prüfe die markierten Felder.",
      ),
    ).toBeTruthy();
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.value).toBe(NOTE);
    expect(within(sheet).queryByText(/gesichert/)).toBeNull();
  });

  it("US-BES-18 a failed connection keeps the form and the text, and says it did not save (P-10)", async () => {
    fakeServer({ network: true });
    render(page());
    const { sheet, field, save } = await notesForm("Notiz schreiben");
    await userEvent.type(field, NOTE);
    await userEvent.click(save);
    expect(await within(sheet).findByRole("alert")).toBeTruthy();
    expect(field.value).toBe(NOTE);
    expect(within(sheet).queryByText(/gesichert/)).toBeNull();
  });
});

/** The navigator and the address of the render, so a test presses Back the way the browser does (US-BES-18, issue 2145). */
const route: { navigate: NavigateFunction | null; search: string; type: string } = {
  navigate: null,
  search: "",
  type: "",
};
function Route() {
  const navigate = useNavigate();
  const location = useLocation();
  route.navigate = navigate;
  route.search = location.search;
  route.type = useNavigationType();
  return null;
}

describe("US-BES-18 unsaved notes survive a second Back (US-QS-15, issue 2145)", () => {
  it("US-BES-18 a second Back with unsaved notes keeps the typed note in its sheet and asks; the address is the notes page", async () => {
    fakeServer();
    render(
      <MemoryRouter>
        <Route />
        <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
      </MemoryRouter>,
    );
    const { field } = await notesForm("Notiz schreiben");
    await userEvent.type(field, NOTE);
    // Leaves the typed field first, as a tap elsewhere does: the blur runs the form's validation inside act. The guard asks
    // about the typed value, not about the focus.
    await act(async () => {
      field.blur();
      await Promise.resolve();
    });
    // Two steps back: the guard entry of the sheet, then the sheet, and the notes page below them is where it lands.
    // Awaited, so React flushes what the Backs render inside the act scope; a sync act reported the suspended work (issue 1629).
    await act(async () => {
      route.navigate?.(-1);
      route.navigate?.(-1);
      await Promise.resolve();
    });
    await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe(NOTE);
    // The sheet stays on screen with its question while the address is the notes page below it (issue 2145).
    expect(route.search).toContain("page=notes");
  });
});

describe("US-QS-32 · F-0139 the notes page opens with the rows of a note (SG-STATE-02)", () => {
  it("US-QS-32 shows the skeleton rows at once as the one status, keeps the hint in place and shows the note when it arrives", async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    fakeServer({ notes: NOTE, hold });
    render(page());
    const notes = await notesPage();
    // No timer ran: the skeleton shows in the render in which the page opens (a pushed page shows it at once).
    expect(within(notes).getAllByRole("status")).toHaveLength(1);
    expect(within(notes).getByRole("status").textContent).toContain("Notiz wird geladen");
    expect(notes.querySelectorAll("[data-skeleton-line]").length).toBeGreaterThanOrEqual(2);
    expect(within(notes).getByText(/Nur du siehst sie/)).toBeTruthy();
    expect(within(notes).queryByRole("button", { name: /Notiz/ })).toBeNull();
    release();
    expect(await within(notes).findByText(NOTE)).toBeTruthy();
    expect(within(notes).queryByRole("status")).toBeNull();
    expect(notes.querySelector("[data-skeleton-line]")).toBeNull();
  });

  it("US-QS-32 the empty answer replaces the skeleton in the same render: no skeleton stays beside the empty section", async () => {
    fakeServer();
    render(page());
    const notes = await notesPage();
    expect(await within(notes).findByText("Noch keine Notiz.")).toBeTruthy();
    expect(notes.querySelector("[data-skeleton-line]")).toBeNull();
    expect(within(notes).queryByRole("status")).toBeNull();
  });

  it("US-QS-32 after 1 s of waiting a quiet line says that the note loads, in the first row of the skeleton", () =>
    expectQuietLoadingLine(<NotesSkeleton label="Notiz wird geladen …" />));
});
