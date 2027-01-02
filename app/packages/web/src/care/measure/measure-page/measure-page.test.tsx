// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import type { GrowthMoments } from "@/achievements";
import { MeasurePage } from "./measure-page";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

/** The growth moments the page reads; a test sets them before it saves (US-ACH-05, issue 1644). */
const growth = vi.hoisted(() => ({ moments: null as GrowthMoments | null }));
vi.mock("@/achievements", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/achievements")>()),
  useGrowthMoments: () => growth.moments,
}));
const UNKNOWN_GROWTH: GrowthMoments = { latest: { kind: "unknown" }, records: new Set() };
const UNKNOWN_NOTE = /Dein Wachstum ist noch unbekannt/;
const MOMENT_GROWTH: GrowthMoments = {
  latest: { kind: "moment", since: "2026-08-01", growth: 3, ratePerYear: 12, record: null },
  records: new Set(),
};
const MOMENT_NOTE = /Wachstumsmoment: 3 cm gewachsen seit/;

/**
 * A refused photo is an alert at its place, in the form or under the field of the entry, never a toast: the list or form
 * keeps its place (US-QS-32, DS-54). No assertive region exists.
 */
async function refusalAlert(): Promise<HTMLElement> {
  const alert = await screen.findByRole("alert");
  expect(document.querySelector('[aria-live="assertive"]')).toBeNull();
  return alert;
}

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const measurement = {
  id: "m1",
  specimenId: "e1",
  date: "2026-10-01",
  value: 12.5,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
};
const specimen = { id: "e1", name: "Bogenhanf" };

function fakeServer(
  opts: {
    loadError?: boolean;
    save?: () => Promise<Response>;
    signs?: string | null;
    withPhoto?: boolean;
    photoSave?: (key?: string) => Promise<Response>;
    existing?: unknown[];
  } = {},
) {
  const photoPosts: { url: string; type: string | undefined; key: string | undefined }[] = [];
  const measurements: unknown[] = [...(opts.existing ?? [])];
  const posts: { body: Record<string, unknown>; key: string | undefined }[] = [];
  let loadAttempts = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith("/photo"))
        return new Response(new Uint8Array([1]), {
          status: 200,
          headers: { "content-type": "image/webp" },
        });
      if (init?.method === "POST" && String(url).includes("/measurements/photo")) {
        const h = init.headers as Record<string, string>;
        photoPosts.push({ url: String(url), type: h["Content-Type"], key: h["Idempotency-Key"] });
        return opts.photoSave
          ? opts.photoSave(h["Idempotency-Key"])
          : response(201, { photo: "p.webp" });
      }
      if (init?.method === "POST") {
        posts.push({
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
          key: (init.headers as Record<string, string>)["Idempotency-Key"],
        });
        if (opts.save) return opts.save();
        measurements.unshift(opts.withPhoto ? { ...measurement, photo: "p.webp" } : measurement);
        return response(201, measurement);
      }
      loadAttempts += 1;
      if (opts.loadError && loadAttempts === 1)
        return response(500, { error: { code: "server.error", text: "Das hat nicht geklappt." } });
      return response(200, {
        specimenId: "e1",
        growthMeasure: "height",
        etiolationSigns: opts.signs ?? null,
        measurements,
        last: measurements[0] ?? null,
        lastRating: measurements.length ? "healthy" : null,
        growth: { count: measurements.length, ratePerYear: null, trend: null, signal: null },
      });
    }),
  );
  return { posts, photoPosts, loads: () => loadAttempts };
}

// The sheet holds no layer of its own (F-0204): it needs no frame for panes, only a router for its link.
const show = (token: () => Promise<string | undefined> = async () => "tok", onBack = vi.fn()) =>
  render(
    <MemoryRouter>
      <MeasurePage
        api="http://api"
        token={token}
        specimen={specimen}
        onBack={onBack}
        onDone={vi.fn()}
      />
    </MemoryRouter>,
  );

/** The page in the announcer of the app shell: a saved measurement is said to the shared live region (US-QS-32). */
const showSaid = (token: () => Promise<string | undefined> = async () => "tok") =>
  render(
    <AnnouncerProvider>
      <MemoryRouter>
        <MeasurePage
          api="http://api"
          token={token}
          specimen={specimen}
          onBack={vi.fn()}
          onDone={vi.fn()}
        />
      </MemoryRouter>
    </AnnouncerProvider>,
  );

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  growth.moments = null;
});

describe("US-WAC-01 Seite Messen", () => {
  it('US-WAC-01 shows "Was messen?" after loading, and an empty plant says "noch keine Messung" above the form (P-09)', async () => {
    fakeServer();
    // The load waits for a gate that the test opens once it has seen the skeleton. A timer for the load raced the timer of
    // the skeleton (200 ms): on a busy machine both fired in one burst and the skeleton never showed (issue 2900).
    const answer = globalThis.fetch;
    let openGate: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      await gate;
      return answer(input, init);
    });
    show();
    const sheet = await screen.findByRole("dialog", { name: "Messen" });
    // The sheet holds an empty live region of its own from the start, so "the status" alone is not the skeleton: wait for the
    // loading text, and check it sits in a status.
    const loading = await within(sheet).findByText(/werden geladen/);
    expect(loading.closest('[role="status"]')).not.toBeNull();
    openGate();
    expect((await screen.findAllByText("noch keine Messung")).length).toBeGreaterThan(0);
    expect(screen.getByText("Was messen?")).toBeTruthy();
    expect(screen.getByText(/Höhe\./)).toBeTruthy();
    expect(screen.getByText(/Miss immer dasselbe Maß an derselben Stelle/)).toBeTruthy();
    expect(screen.getByLabelText("Messwert")).toBeTruthy();
  });

  it("US-WAC-03 · US-QS-32 · F-0204 Messen reads no growth, trend or last assessment: the growth lives on the plant page, and the sheet has no second reading layer", async () => {
    fakeServer();
    show();
    await screen.findAllByText("noch keine Messung");
    await userEvent.type(screen.getByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await vi.waitFor(() =>
      expect(screen.getByText("Letzte Messung").nextElementSibling?.textContent).toContain("12,5"),
    );
    const sheet = screen.getByRole("dialog", { name: "Messen" });
    for (const word of [/Wachstum:/, /\bRate\b/, /^Trend$/, /Letzte Qualität/, /unbekannt/]) {
      expect(within(sheet).queryByText(word)).toBeNull();
    }
    expect(within(sheet).queryByText("Wachstum")).toBeNull();
    // The one way to the history is the plain link (SG-COPY-03): no "Messverlauf", no layer, no tabs of a course.
    expect(within(sheet).queryByRole("button", { name: /Messverlauf|^Verlauf/ })).toBeNull();
    expect(screen.queryByRole("group", { name: "Teile des Verlaufs" })).toBeNull();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("US-WAC-01 saves with Idempotency-Key, reports the measurement and shows it in the fact line", async () => {
    const { posts } = fakeServer();
    showSaid();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect(await screen.findByText("Gesichert: 12,5 cm am 01.10.2026.")).toBeTruthy();
    await vi.waitFor(() =>
      expect(plain(screen.getByText("Letzte Messung").nextElementSibling?.textContent)).toContain(
        "12,5 cm",
      ),
    );
    expect(posts[0]?.body).toMatchObject({ value: 12.5, quality: "healthy" });
    expect(posts[0]?.key).toBeTruthy();
  });

  it("US-QS-03 a second try after a lost answer sends the same Idempotency-Key: one measurement", async () => {
    const save = vi
      .fn<() => Promise<Response>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementation(() => response(201, measurement));
    const { posts } = fakeServer({ save });
    showSaid();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect(await screen.findByText("Gesichert: 12,5 cm am 01.10.2026.")).toBeTruthy();
    expect(posts).toHaveLength(2);
    expect(posts[1]?.key).toBe(posts[0]?.key);
  });

  it("US-QS-03 a lost answer, then an edited tap with the same key: the banner names the saved measurement, and its dismiss control frees the key", async () => {
    const save = vi
      .fn<() => Promise<Response>>()
      .mockImplementationOnce(() => Promise.reject(new TypeError("Failed to fetch")))
      .mockImplementationOnce(() =>
        response(409, {
          error: {
            code: "idempotency.key_conflict",
            text: "x",
            data: { saved: measurement },
          },
        }),
      )
      .mockImplementation(() => response(201, measurement));
    const { posts } = fakeServer({ save });
    show();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await userEvent.clear(screen.getByLabelText(/Messwert/));
    await userEvent.type(screen.getByLabelText(/Messwert/), "13");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect(
      await screen.findByText(
        "Gesichert ist: 12,5 cm am 01.10.2026. Deine Änderung ist noch nicht gesichert.",
      ),
    ).toBeTruthy();
    expect(posts[1]?.key).toBe(posts[0]?.key);
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByText(/Gesichert ist:/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(3));
    expect(posts[2]?.key).not.toBe(posts[0]?.key);
  });

  it('US-WAC-02 "Wie erkennen?" opens the etiolation signs of the species; etiolated/thin is sent', async () => {
    const { posts } = fakeServer({ signs: "Rosette streckt sich, Blätter werden blass." });
    showSaid();
    const summary = await screen.findByText("Wie erkennen?");
    const details = summary.closest("details");
    expect(details?.open).toBe(false);
    await userEvent.click(summary);
    expect(details?.open).toBe(true);
    expect(screen.getByText(/Rosette streckt sich, Blätter werden blass\./)).toBeTruthy();
    await userEvent.type(screen.getByLabelText(/Messwert/), "8");
    await userEvent.selectOptions(screen.getByLabelText("Qualität"), "etiolated");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await screen.findByText(/Gesichert:/);
    expect(posts[0]?.body).toMatchObject({ value: 8, quality: "etiolated" });
  });

  it("US-WAC-02 the third quality reads Auffällig; it asks for no cause and the note stays optional", async () => {
    const { posts } = fakeServer({ signs: null });
    showSaid();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "8");
    const quality = screen.getByLabelText("Qualität") as HTMLSelectElement;
    expect([...quality.options].map((o) => o.text)).toEqual([
      "Gesund",
      "Vergeilt/dünn",
      "Auffällig",
    ]);
    const fields = document.querySelectorAll("input, select, textarea").length;
    await userEvent.selectOptions(quality, "Auffällig");
    expect(document.querySelectorAll("input, select, textarea")).toHaveLength(fields);
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await screen.findByText(/Gesichert:/);
    expect(posts[0]?.body).toMatchObject({ value: 8, quality: "conspicuous" });
    expect(posts[0]?.body).not.toHaveProperty("note", expect.any(String));
  });

  it("US-WAC-02 without etiolation signs of the species there is no disclosure, nothing invented (P-08)", async () => {
    fakeServer({ signs: null });
    show();
    await screen.findAllByText("noch keine Messung");
    expect(screen.queryByText("Wie erkennen?")).toBeNull();
  });

  it("US-WAC-01 an invalid input is rejected before sending and writes nothing", async () => {
    const { posts } = fakeServer();
    show();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,3");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Schritten von 0,5");
    expect(posts).toHaveLength(0);
  });

  it("US-WAC-01 an emptied date is refused in the form: no call, the date field has the focus, the text names the date (P-10)", async () => {
    const { posts } = fakeServer();
    show();
    const date = await screen.findByLabelText("Datum");
    await userEvent.type(screen.getByLabelText(/Messwert/), "12,5");
    await userEvent.clear(date);
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Gib ein Datum an, das es gibt",
    );
    expect(date.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(date);
    expect(posts).toHaveLength(0);
  });

  it("US-WAC-01 a typed date that is no real day (31.02.2026) is refused the same way and writes nothing", async () => {
    const { posts } = fakeServer();
    show();
    const date = await screen.findByLabelText("Datum");
    await userEvent.type(screen.getByLabelText(/Messwert/), "12,5");
    await userEvent.clear(date);
    await userEvent.type(date, "31.02.2026");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    // One message under the field, the one the field shows on leaving it (US-QS-32, SG-FORM-05).
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Kein gültiges Datum. Gib es als TT.MM.JJJJ an.",
    );
    expect(date.getAttribute("aria-invalid")).toBe("true");
    expect(posts).toHaveLength(0);
  });

  it("US-WAC-01 · DS-49 if the server rejects, the German text of its code is there and the input stays", async () => {
    fakeServer({
      save: () =>
        response(404, {
          error: { code: "specimen.not_found", text: "Die Pflanze gibt es nicht." },
        }),
    });
    show();
    const field = await screen.findByLabelText(/Messwert/);
    await userEvent.type(field, "10");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      ERROR_TEXTS["specimen.not_found"],
    );
    expect((field as HTMLInputElement).value).toBe("10");
  });

  it("US-WAC-01 without sign-in while saving: hint to sign in instead of a call", async () => {
    const { posts } = fakeServer();
    let signedIn = true;
    show(async () => (signedIn ? "tok" : undefined));
    await userEvent.type(await screen.findByLabelText(/Messwert/), "10");
    signedIn = false;
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      ERROR_TEXTS["access.not_signed_in"],
    );
    expect(posts).toHaveLength(0);
  });

  it("US-WAC-01 a load error offers reload, afterwards the view appears", async () => {
    fakeServer({ loadError: true });
    show();
    expect((await screen.findByRole("alert")).textContent).toContain("Das hat nicht geklappt.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("link", { name: "Verlauf ansehen" })).toBeTruthy();
  });

  it("US-WAC-01 without sign-in while loading: error text, no call to the API", async () => {
    fakeServer();
    show(async () => undefined);
    expect((await screen.findByRole("alert")).textContent).toContain("Melde dich neu an.");
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-SHEET-04 Abbrechen of the top bar is the close of the sheet: it calls the way Back goes", async () => {
    fakeServer();
    const back = vi.fn();
    show(async () => "tok", back);
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    expect(back).toHaveBeenCalledOnce();
  });

  it("US-QS-32 · SG-SHEET-04 the photo status is the status line of the top bar, and there is no footer", async () => {
    fakeServer();
    show();
    await screen.findAllByText("noch keine Messung");
    await vi.waitFor(() =>
      expect(document.querySelector("[data-top-bar-status] p[role='status']")).not.toBeNull(),
    );
    // The sheet itself sits at the bottom of the window; nothing inside its content is a footer.
    const form = screen.getByRole("form", { name: "Messung erfassen" });
    expect(form.querySelector("[class*='bottom-0'], [class*='sticky']")).toBeNull();
    expect(document.querySelector("[data-layer-bar]")).toBeNull();
  });

  it.each([
    ["unknown", UNKNOWN_GROWTH, UNKNOWN_NOTE],
    ["moment", MOMENT_GROWTH, MOMENT_NOTE],
  ])(
    "US-QS-32 · SG-FEED-05 after a save with a growth note (%s) no card lies over the form: the fields stay in view and no Schließen is offered (issue 1877, F-0062)",
    async (_kind, moments, note) => {
      fakeServer();
      growth.moments = moments;
      show();
      const field = await screen.findByLabelText(/Messwert/);
      await userEvent.type(field, "12,5");
      await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
      // The result shows in place: the fact line names the saved measurement.
      await vi.waitFor(() =>
        expect(screen.getByText("Letzte Messung").nextElementSibling?.textContent).toContain(
          "12,5",
        ),
      );
      expect(document.querySelector('[data-slot="growth-note"]')).toBeNull();
      expect(screen.queryByText(note)).toBeNull();
      expect(screen.queryByRole("button", { name: "Schließen" })).toBeNull();
      expect(screen.getByLabelText(/Messwert/)).toBe(field);
      expect(screen.getByLabelText("Datum")).toBeTruthy();
    },
  );

  it("US-QS-32 · SG-FEED-01 · SG-FEED-05 after a save the growth of that save shows beside the link Verlauf ansehen, in the line that is there before it, so nothing moves", async () => {
    fakeServer();
    growth.moments = MOMENT_GROWTH;
    show();
    const facts = (await screen.findByText("Letzte Messung")).closest("dl") as HTMLElement;
    const link = await screen.findByRole("link", { name: "Verlauf ansehen" });
    // The line of the link is there before the save, on every width, and says no growth yet.
    // The row of the line is the one box in the slot.
    const row = () => link.closest('[data-slot="history-line"]')?.firstElementChild;
    const line = row() as HTMLElement;
    expect(line).toBeTruthy();
    expect(line.textContent).toBe("Verlauf ansehen");
    expect(plain(facts.textContent ?? "")).not.toMatch(/seit/);
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await vi.waitFor(() =>
      expect(plain(line.textContent ?? "")).toContain("3 cm gewachsen seit 01.08.2026"),
    );
    // The same line and the same link stay: the growth is one more part of it, so the height does not change.
    expect(row()).toBe(line);
    expect(line.firstElementChild?.contains(link)).toBe(true);
    // The row never wraps (no flex-wrap). The growth takes the room beside the link and at most two lines of it, which fit in
    // the height of the link, so it is whole on a 360 px phone and nothing moves (US-ACH-05, issue 3347, SG-FEED-05).
    expect(line.className).not.toMatch(/wrap/);
    const growthPart = [...line.children].find((part) => /seit/.test(part.textContent ?? ""));
    expect(growthPart?.className.split(" ")).toEqual(
      expect.arrayContaining(["min-w-0", "line-clamp-2", "text-sm"]),
    );
    expect(growthPart?.className).not.toMatch(/truncate|whitespace-nowrap/);
    // The fact line keeps only the label and the value with its date, whatever the growth is.
    expect(plain(facts.querySelector("dd")?.textContent ?? "")).toContain("12,5 cm");
    expect(facts.querySelectorAll("dd")).toHaveLength(1);
    expect(plain(facts.textContent ?? "")).not.toMatch(/seit/);
    expect(document.querySelector('[data-slot="growth-note"]')).toBeNull();
    // The line says the growth, not the label of the announcement and not the record.
    expect(plain(line.textContent ?? "")).not.toMatch(/Wachstumsmoment|Rekord/);
  });

  it("US-QS-32 · P-08 · SG-FEED-05 an unknown growth shows nothing extra: the line of the link stays the same, and the live region says the unknown", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    showSaid();
    const facts = (await screen.findByText("Letzte Messung")).closest("dl") as HTMLElement;
    const line = (await screen.findByRole("link", { name: "Verlauf ansehen" })).closest(
      '[data-slot="history-line"]',
    ) as HTMLElement;
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    fireEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    const region = document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]');
    await vi.waitFor(() =>
      expect(region?.textContent).toContain("Dein Wachstum ist noch unbekannt"),
    );
    expect(line.isConnected).toBe(true);
    expect(line.textContent).toBe("Verlauf ansehen");
    expect(facts.querySelectorAll("dd")).toHaveLength(1);
    expect(plain(facts.textContent ?? "")).not.toMatch(/seit|unbekannt/);
  });

  it("US-QS-32 · SG-FEED-02 · SG-FEED-04 a save is told once: the live region says the confirmation with the growth note, and nothing else on the page repeats it (issue 1877)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    showSaid();
    const field = await screen.findByLabelText(/Messwert/);
    await userEvent.type(field, "12,5");
    // A click without a pointer move, as the Enter key sends it: no control takes the focus (SG-FEED-04).
    fireEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    const region = document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]');
    await vi.waitFor(() =>
      expect(region?.textContent).toContain("Dein Wachstum ist noch unbekannt"),
    );
    expect(region?.textContent?.match(/Dein Wachstum ist noch unbekannt/g)).toHaveLength(1);
    // A no-break space joins value and unit (US-QS-24): it reads as a space.
    expect(region?.textContent?.replace(/\u00a0/g, " ")).toContain("Gesichert: 12,5 cm");
    // Outside the region nothing says the note: it is not a second message (SG-FEED-02).
    const page = document.body.cloneNode(true) as HTMLElement;
    page.querySelector('.sr-only[aria-live="polite"]')?.remove();
    expect(page.textContent).not.toMatch(/Dein Wachstum ist noch unbekannt/);
    // The announcement never moves the focus (SG-FEED-04).
    expect(document.activeElement).toBe(field);
  });

  it("US-QS-32 · SG-FEED-02 · SG-FEED-04 a growth moment is told once in the live region, and the fact line shows only its plain growth, never the announcement text", async () => {
    fakeServer();
    growth.moments = MOMENT_GROWTH;
    showSaid();
    const field = await screen.findByLabelText(/Messwert/);
    await userEvent.type(field, "12,5");
    fireEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    const region = document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]');
    await vi.waitFor(() => expect(plain(region?.textContent ?? "")).toMatch(MOMENT_NOTE));
    expect(plain(region?.textContent ?? "").match(/Wachstumsmoment/g)).toHaveLength(1);
    const page = document.body.cloneNode(true) as HTMLElement;
    page.querySelector('.sr-only[aria-live="polite"]')?.remove();
    // The line shows the growth in place; the label and the confirmation of the announcement are said only by the region.
    expect(plain(page.textContent ?? "")).toContain("3 cm gewachsen seit 01.08.2026");
    expect(plain(page.textContent ?? "")).not.toMatch(/Wachstumsmoment|Gesichert:/);
    expect(document.activeElement).toBe(field);
  });

  it("US-WAC-01 · DS-52 while loading, a skeleton with the one loading status mirrors the page", async () => {
    fakeServer();
    delayLoads();
    show();
    const sheet = await screen.findByRole("dialog", { name: "Messen" });
    expect(await within(sheet).findAllByRole("status")).toHaveLength(1);
    expect(sheet.querySelectorAll('[aria-hidden="true"].animate-pulse').length).toBeGreaterThan(0);
  });

  it("US-WAC-01 · DS-48 an invalid input focuses the first invalid field and links its message", async () => {
    fakeServer();
    show();
    const field = await screen.findByLabelText(/Messwert/);
    await userEvent.type(field, "12,3");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    const alert = await screen.findByRole("alert");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toContain(alert.id);
    expect(document.activeElement).toBe(field);
  });
});

const IMAGE = new File([new Uint8Array([1, 2, 3])], "pflanze.jpg", { type: "image/jpeg" });
const fillValue = async (v: string) => userEvent.type(await screen.findByLabelText(/Messwert/), v);
const save = () => userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
/** A photo request that stays open until the test answers it: the photo is still on its way (US-WAC-06). */
function heldPhoto() {
  let release: (answer: Promise<Response>) => void = () => undefined;
  const answer = new Promise<Response>((resolve) => {
    release = (later) => resolve(later);
  });
  return { answer, release };
}

describe("US-WAC-05 photo in the form", () => {
  it("US-WAC-05 the form sends the chosen photo after the measurement, for its date, as raw file with Idempotency-Key", async () => {
    const { posts, photoPosts } = fakeServer({ withPhoto: true });
    showSaid();
    await fillValue("12,5");
    await userEvent.upload(screen.getByLabelText("Foto wählen"), IMAGE);
    await save();
    await screen.findByText(/Gesichert:/);
    expect(posts).toHaveLength(1);
    expect(photoPosts).toHaveLength(1);
    expect(photoPosts[0]?.type).toBe("image/jpeg");
    expect(photoPosts[0]?.key).toBeTruthy();
    expect(photoPosts[0]?.url).toMatch(
      /\/specimens\/e1\/measurements\/photo\?.*date=\d{4}-\d{2}-\d{2}/,
    );
  });

  it("US-WAC-05 without a chosen photo nothing is uploaded", async () => {
    const { photoPosts } = fakeServer();
    showSaid();
    await fillValue("12,5");
    await save();
    await screen.findByText(/Gesichert:/);
    expect(photoPosts).toHaveLength(0);
  });

  it("US-QS-24 · US-QS-32 the optional note and photo sit behind Mehr Angaben, closed; the save sits in the top bar of the sheet, not in a footer", async () => {
    fakeServer();
    show();
    await screen.findAllByText("noch keine Messung");
    const more = screen.getByText("Mehr Angaben").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(more.contains(screen.getByRole("group", { name: "Foto (optional)" }))).toBe(true);
    expect(more.contains(screen.getByLabelText("Notiz (optional)"))).toBe(true);
    const save = screen.getByRole("button", { name: "Messung sichern" });
    const bar = save.closest("[data-top-bar]") as HTMLElement;
    expect(bar).not.toBeNull();
    expect(save.className).not.toContain("bottom-0");
    // Abbrechen leads, the title stands between, the save trails, and all come before the first field (SG-SHEET-04).
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    const title = within(bar).getByRole("heading", { name: "Messen" });
    expect(cancel.closest("[data-top-bar-leading]")).not.toBeNull();
    expect(cancel.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(title.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(
      bar.compareDocumentPosition(screen.getByLabelText(/Messwert/)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
    // The status line of the photo stands right under the bar, where the keeper pressed the save (US-WAC-06).
    const status = bar.parentElement?.querySelector("p[role='status']");
    expect(bar.nextElementSibling).toBe(status?.parentElement);
  });

  it("US-QS-32 · SG-SHEET-04 the top bar is outside the form and its scroll region, and nothing sticks: one pair at a time", async () => {
    setViewportWidth(1024);
    try {
      fakeServer();
      show();
      await screen.findAllByText("noch keine Messung");
      const save = screen.getByRole("button", { name: "Messung sichern" });
      const bar = save.closest("[data-top-bar]") as HTMLElement;
      expect(bar.className).not.toMatch(/\b(sticky|fixed)\b/);
      expect(screen.getAllByRole("button", { name: "Messung sichern" })).toHaveLength(1);
      const form = screen.getByRole("form", { name: "Messung erfassen" });
      expect(form.contains(save)).toBe(false);
      expect(form.closest("[data-scroll-region]")?.contains(bar)).toBe(false);
    } finally {
      setViewportWidth(360);
    }
  });

  it("US-QS-24 a refused photo opens Mehr Angaben, so its message is never hidden (P-10)", async () => {
    fakeServer();
    show();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent
      .setup({ applyAccept: false })
      .upload(
        screen.getByLabelText("Foto wählen"),
        new File(["x"], "x.pdf", { type: "application/pdf" }),
      );
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("JPEG, PNG oder WebP");
    expect(alert.closest("details")?.open).toBe(true);
  });

  it("a file that is not an image is rejected before sending and writes nothing", async () => {
    const { posts, photoPosts } = fakeServer();
    show();
    await fillValue("12,5");
    await userEvent
      .setup({ applyAccept: false })
      .upload(
        screen.getByLabelText("Foto wählen"),
        new File(["x"], "x.pdf", { type: "application/pdf" }),
      );
    await save();
    expect((await screen.findByRole("alert")).textContent).toContain("JPEG, PNG oder WebP");
    expect(posts).toHaveLength(0);
    expect(photoPosts).toHaveLength(0);
  });

  it("US-WAC-06 if the photo is refused the measurement stays saved, says so, and the German text of the code is shown (P-10)", async () => {
    fakeServer({
      photoSave: () =>
        response(415, { error: { code: "media.type_unsupported", text: "raw server text" } }),
    });
    show();
    await fillValue("12,5");
    await userEvent.upload(screen.getByLabelText("Foto wählen"), IMAGE);
    await save();
    const alert = await refusalAlert();
    expect(alert.textContent).toContain("Die Messung ist gesichert, das Foto nicht.");
    expect(alert.textContent).toContain(ERROR_TEXTS["media.type_unsupported"]);
    expect(hasErrorMark(alert)).toBe(true); // SG-STATE-03
    expect(alert.textContent).not.toContain("raw server text");
    expect(screen.queryAllByText(/Gesichert/)).toHaveLength(0);
  });

  it("US-WAC-06 while the photo is stored the page says so, the fact line shows the measurement, and nothing is confirmed yet (P-10)", async () => {
    const held = heldPhoto();
    const { photoPosts } = fakeServer({ photoSave: () => held.answer });
    show();
    await fillValue("12,5");
    await userEvent.upload(screen.getByLabelText("Foto wählen"), IMAGE);
    await save();
    await vi.waitFor(() => expect(photoPosts).toHaveLength(1));
    const status = await screen.findByText("Foto wird gesichert …");
    expect(status.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryAllByText(/Gesichert/)).toHaveLength(0);
    // The measurement is stored, so the fact line shows it while the photo is still on its way.
    await vi.waitFor(() =>
      expect(screen.getByText("Letzte Messung").nextElementSibling?.textContent).toContain("12,5"),
    );
    // US-QS-32, SG-BTN-04: the label stays; the spinner beside it says "Sichert …" to a screen reader.
    const busy = screen.getByRole("button", { name: /Sichert … ?Sichern/ });
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    held.release(response(201, { photo: "p.webp" }));
  });

  it("US-WAC-06 after the photo is stored the confirmation appears once, with the measurement text, and the status is gone", async () => {
    const held = heldPhoto();
    fakeServer({ photoSave: () => held.answer });
    showSaid();
    await fillValue("12,5");
    await userEvent.upload(screen.getByLabelText("Foto wählen"), IMAGE);
    await save();
    await screen.findByText("Foto wird gesichert …");
    held.release(response(201, { photo: "p.webp" }));
    expect(await screen.findByText("Gesichert: 12,5 cm am 01.10.2026.")).toBeTruthy();
    expect(screen.queryByText("Foto wird gesichert …")).toBeNull();
    expect(screen.queryAllByText(/Gesichert/)).toHaveLength(1);
  });

  it("US-WAC-06 a store that refuses the photo: no success text comes before the error, and the error says the measurement is kept (P-10)", async () => {
    fakeServer({
      photoSave: () =>
        response(502, { error: { code: "media.storage_unavailable", text: "raw server text" } }),
    });
    show();
    await fillValue("12,5");
    await userEvent.upload(screen.getByLabelText("Foto wählen"), IMAGE);
    await save();
    const alert = await refusalAlert();
    // Nothing says "Gesichert" before or beside the error: the success text would be a lie about the photo (P-10).
    expect(screen.queryAllByText(/Gesichert/)).toHaveLength(0);
    expect(alert.textContent).toContain("Die Messung ist gesichert, das Foto nicht.");
    expect(alert.textContent).toContain(ERROR_TEXTS["media.storage_unavailable"]);
    expect(alert.textContent).not.toContain("raw server text");
  });
});

/** A photo field offers the phone's camera or gallery: an image input, and no `capture` attribute that would force the camera. */
describe("US-QS-07 taking a photo offers the camera", () => {
  const imageInput = (field: HTMLElement) => {
    expect(field.getAttribute("type")).toBe("file");
    expect(field.hasAttribute("capture")).toBe(false);
    const types = (field.getAttribute("accept") ?? "").split(",");
    expect(types.length).toBeGreaterThan(0);
    for (const type of types) expect(type.startsWith("image/")).toBe(true);
  };

  it("US-QS-07 taking a photo offers the camera: the photo field keeps an image picker without capture and has a camera button beside it (issue 1820)", async () => {
    setViewportWidth(1024);
    fakeServer({ existing: [measurement] });
    show();
    imageInput(await screen.findByLabelText("Foto wählen"));
    const cameras = screen.getAllByLabelText("Foto aufnehmen");
    expect(cameras).toHaveLength(1);
    for (const camera of cameras) expect(camera.getAttribute("capture")).toBe("environment");
  });
});

describe("US-QS-32 · SG-SHEET-04 · SG-SHAPE-02 the confirming action of Messen is one short word", () => {
  it("US-QS-32 the button in the bar reads Sichern, so it is one line in the pill at 360 px, and its name still says what it saves", async () => {
    fakeServer();
    show();
    const save = await screen.findByRole("button", { name: "Messung sichern" });
    expect(save.textContent).toBe("Sichern");
    expect(save.closest("[data-top-bar-trailing]")).not.toBeNull();
  });
});

describe("US-QS-32 the photo field is a group named by its label, and its input by its face (issue 1981)", () => {
  it("US-QS-32 a new measurement's photo is the group 'Foto (optional)' with the input 'Foto wählen'", async () => {
    fakeServer();
    show();
    const group = await screen.findByRole("group", { name: "Foto (optional)" });
    expect(within(group).getByLabelText("Foto wählen").getAttribute("type")).toBe("file");
  });

  it("US-QS-32 · F-0205 no reading carries its own photo form in Messen: with readings there is only the group 'Foto (optional)' of the new measurement", async () => {
    setViewportWidth(1024);
    fakeServer({
      existing: [
        { ...measurement, id: "m2" },
        { ...measurement, id: "m1", date: "2026-09-01", value: 11, photo: "p.webp" },
      ],
    });
    show();
    await screen.findByRole("group", { name: "Foto (optional)" });
    await vi.waitFor(() =>
      expect(screen.getByText("Letzte Messung").nextElementSibling?.textContent).toContain("12,5"),
    );
    expect(screen.queryByRole("group", { name: /Foto hinzufügen|Foto ersetzen/ })).toBeNull();
    expect(screen.getAllByLabelText("Foto wählen")).toHaveLength(1);
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
    expect(screen.queryByRole("img")).toBeNull();
  });
});

describe("US-QS-32 · SG-SHEET-02 · SG-SHEET-09 Messen is a modal sheet at full height", () => {
  it("US-QS-32 it is a dialog named Messen, with the plant's name as its first line and no page header", async () => {
    fakeServer();
    show();
    const sheet = await screen.findByRole("dialog", { name: "Messen" });
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    expect(sheet.querySelector("[data-page-header]")).toBeNull();
    const name = within(sheet).getByText("Bogenhanf");
    const form = await within(sheet).findByRole("form", { name: "Messung erfassen" });
    expect(name.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(within(sheet).queryByRole("button", { name: /^Zurück zu / })).toBeNull();
  });

  it("US-QS-32 · SG-SHEET-02 below md it opens at full height, the sheet has both heights", async () => {
    setViewportWidth(360);
    fakeServer();
    show();
    const sheet = await screen.findByRole("dialog", { name: "Messen" });
    await vi.waitFor(() => expect(sheet.getAttribute("data-sheet-height")).not.toBeNull());
    expect(sheet.style.getPropertyValue("--sheet-height")).not.toBe("auto");
    expect(await within(sheet).findByRole("button", { name: "Abbrechen" })).toBeTruthy();
  });
});

/** The address the router is at, and the history state it was moved there with: what a click on the link did. */
function WhereAmI() {
  const { pathname, search, state } = useLocation();
  return (
    <p data-testid="where" data-state={JSON.stringify(state)}>
      {pathname}
      {search}
    </p>
  );
}

const showAt = (entry: string) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <MeasurePage
        api="http://api"
        token={async () => "tok"}
        specimen={specimen}
        onBack={vi.fn()}
        onDone={vi.fn()}
      />
      <WhereAmI />
    </MemoryRouter>,
  );

describe("US-QS-32 · F-0204 · SG-COPY-03 Messen has one plain link to the history, not a reading layer of its own", () => {
  it('US-QS-32 · F-0204 the fact line carries the plain link "Verlauf ansehen" to the page Verlauf of the plant; "Messverlauf (n)" is gone', async () => {
    fakeServer({ existing: [measurement] });
    show();
    const link = await screen.findByRole("link", { name: "Verlauf ansehen" });
    expect(link.getAttribute("href")).toBe("/collection/plant/e1?page=verlauf");
    // The link sits in its own line right under the fact line of the last measurement (P-09: the next step is one tap).
    const line = link.closest('[data-slot="history-line"]');
    expect(line?.previousElementSibling?.textContent).toContain("Letzte Messung");
    expect(screen.queryByRole("button", { name: /Messverlauf/ })).toBeNull();
    expect(screen.queryByText(/Messverlauf/)).toBeNull();
    // It names no count: the history is not a second list in this sheet.
    expect(link.textContent).toBe("Verlauf ansehen");
  });

  it("US-QS-32 · F-0204 the link is there without any reading too: the history page says what to do next (P-09)", async () => {
    fakeServer();
    show();
    expect(await screen.findByRole("link", { name: "Verlauf ansehen" })).toBeTruthy();
  });

  it("US-QS-32 · F-0204 · SG-NAV-04 the link keeps the tab of the plant page in its address and names the plant page as the page below", async () => {
    fakeServer();
    showAt("/collection/plant/e1?tab=pflege&form=measure&plant=e1");
    const link = await screen.findByRole("link", { name: "Verlauf ansehen" });
    expect(link.getAttribute("href")).toBe("/collection/plant/e1?tab=pflege&page=verlauf");
    await userEvent.click(link);
    // The sheet is replaced by the page (no form, no sheet in the address): Back and the chevron return to the plant.
    expect(screen.getByTestId("where").textContent).toBe(
      "/collection/plant/e1?tab=pflege&page=verlauf",
    );
    expect(JSON.parse(screen.getByTestId("where").dataset.state ?? "null")).toMatchObject({
      below: "/collection/plant/e1",
    });
  });

  it("US-QS-32 · F-0204 the id of the plant is encoded in the address", async () => {
    fakeServer();
    render(
      <MemoryRouter>
        <MeasurePage
          api="http://api"
          token={async () => "tok"}
          specimen={{ id: "a/b c", name: "Bogenhanf" }}
          onBack={vi.fn()}
          onDone={vi.fn()}
        />
      </MemoryRouter>,
    );
    const link = await screen.findByRole("link", { name: "Verlauf ansehen" });
    expect(link.getAttribute("href")).toBe("/collection/plant/a%2Fb%20c?page=verlauf");
  });

  it("US-QS-32 · SG-SHEET-01 Messen is one sheet for one task: nothing in it opens another dialog", async () => {
    fakeServer({ existing: [measurement] });
    show();
    await screen.findByRole("link", { name: "Verlauf ansehen" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(document.querySelector("[aria-haspopup='dialog']")).toBeNull();
  });
});
