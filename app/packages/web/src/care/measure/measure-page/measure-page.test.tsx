// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import type { GrowthMoments } from "@/achievements";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { MeasurePage } from "./measure-page";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { hasOwnBorder, isPlain } from "@/shared/ui/button.roles";

/** The growth moments the page reads; a test sets them before it saves (US-ACH-05, issue 1644). */
const growth = vi.hoisted(() => ({ moments: null as GrowthMoments | null }));
vi.mock("@/achievements", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/achievements")>()),
  useGrowthMoments: () => growth.moments,
}));
const UNKNOWN_GROWTH: GrowthMoments = { latest: { kind: "unknown" }, records: new Set() };
const UNKNOWN_NOTE = /Dein Wachstum ist noch unbekannt/;

/** A box for a mocked `getBoundingClientRect`: jsdom lays nothing out, so the placement tests give the rects a place (issue 1644). */
const rectAt = (top: number, bottom: number): DOMRect =>
  ({
    top,
    bottom,
    left: 0,
    right: 0,
    width: 0,
    height: bottom - top,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

/**
 * A refused photo is an alert at its place, in the form or under the field of the entry, never a toast: the list or form
 * keeps its place (US-QS-32, DS-54). The toast region of the test wrapper stays empty.
 */
async function refusalAlert(): Promise<HTMLElement> {
  const alert = await screen.findByRole("alert");
  expect(document.querySelector('[aria-live="assertive"]')?.textContent ?? "").toBe("");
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

// The page sits in the frame of the collection area (US-QS-15), so the course layer opens in its pane.
const show = (token: () => Promise<string | undefined> = async () => "tok", onBack = vi.fn()) =>
  render(
    <MemoryRouter>
      <LayerHost>
        <MeasurePage api="http://api" token={token} specimen={specimen} onBack={onBack} />
      </LayerHost>
    </MemoryRouter>,
  );

/** The page in the announcer of the app shell: a saved measurement is said to the shared live region (US-QS-32). */
const showSaid = (token: () => Promise<string | undefined> = async () => "tok") =>
  render(
    <AnnouncerProvider>
      <MemoryRouter>
        <LayerHost>
          <MeasurePage api="http://api" token={token} specimen={specimen} onBack={vi.fn()} />
        </LayerHost>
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

/** The course lives in its own layer "Messverlauf", opened from the fact line (US-WAC-01, US-QS-15). */
const openCourse = async () =>
  userEvent.click(await screen.findByRole("button", { name: /^Messverlauf \(/ }));

/** The entries and their photos are in the part "Messungen" of the layer (US-QS-15). */
const openEntries = async () => {
  await openCourse();
  await userEvent.click(await screen.findByRole("button", { name: "Messungen" }));
};

describe("US-WAC-01 Seite Messen", () => {
  it('US-WAC-01 shows "Was messen?" after loading and the empty course with next step (P-09)', async () => {
    fakeServer();
    delayLoads();
    show();
    expect((await screen.findByRole("status")).textContent).toContain("werden geladen");
    expect((await screen.findAllByText("noch keine Messung")).length).toBeGreaterThan(0);
    await openCourse();
    expect(await screen.findByText("Noch keine Messung.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Messung erfassen" })).toBeTruthy();
    expect(screen.getByText(/Höhe\./)).toBeTruthy();
  });

  it('US-WAC-03 · US-QS-32 · Q-34 shows rate and trend of the view; with one measurement the growth is "unbekannt" with its one reason line', async () => {
    fakeServer();
    show();
    await screen.findAllByText("noch keine Messung");
    await userEvent.type(screen.getByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await openCourse();
    expect(await screen.findByText("unbekannt")).toBeTruthy();
    expect(screen.getByText("ab 90 Tagen zwischen zwei Messungen")).toBeTruthy();
    expect(screen.queryByText("Trend")).toBeNull();
  });

  it("US-WAC-01 saves with Idempotency-Key, reports the measurement and reloads the course", async () => {
    const { posts } = fakeServer();
    showSaid();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect(await screen.findByText("Gesichert: 12,5 cm am 01.10.2026.")).toBeTruthy();
    await openEntries();
    expect(
      await screen.findByRole("heading", {
        level: 3,
        name: (name) => plain(name) === "12,5 cm · 01.10.2026",
      }),
    ).toBeTruthy();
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
    expect(await screen.findByRole("button", { name: /^Messverlauf \(/ })).toBeTruthy();
  });

  it("US-WAC-01 without sign-in while loading: error text, no call to the API", async () => {
    fakeServer();
    show(async () => undefined);
    expect((await screen.findByRole("alert")).textContent).toContain("Bitte melde dich neu an.");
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

  it("US-QS-15 · the growth note is an overlay that takes no place: the form keeps its node and place with and without it, and the save button is never under it (issue 1644, F8)", async () => {
    fakeServer();
    show();
    const field = await screen.findByLabelText(/Messwert/);
    const form = screen.getByRole("form", { name: "Messung erfassen" });
    expect(document.querySelector('[data-slot="growth-note"]')).toBeNull();
    growth.moments = UNKNOWN_GROWTH;
    await userEvent.type(field, "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await screen.findByText(UNKNOWN_NOTE);
    const overlay = document.querySelector<HTMLElement>('[data-slot="growth-note"]');
    // Absolute, in the wrapper of the form: the form is the same node in the same place in the flow.
    expect(overlay?.className).toContain("absolute");
    expect(overlay?.parentElement).toBe(form.parentElement);
    expect(screen.getByRole("form", { name: "Messung erfassen" })).toBe(form);
    expect(overlay?.contains(screen.getByRole("button", { name: "Messung sichern" }))).toBe(false);
  });

  it("US-QS-15 · the growth note is announced once per save, through the one polite region (issue 1644, F8)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    render(
      <AnnouncerProvider>
        <MemoryRouter>
          <LayerHost>
            <MeasurePage
              api="http://api"
              token={async () => "tok"}
              specimen={specimen}
              onBack={vi.fn()}
            />
          </LayerHost>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    const region = document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]');
    await vi.waitFor(() =>
      expect(region?.textContent).toContain("Dein Wachstum ist noch unbekannt"),
    );
    expect(region?.textContent?.match(/Dein Wachstum ist noch unbekannt/g)).toHaveLength(1);
  });

  it("US-QS-15 · the growth note closes with Schließen and when the keeper types in the form, and shows again at the next save (issue 1644, F8)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    show();
    const field = await screen.findByLabelText(/Messwert/);
    const save = screen.getByRole("button", { name: "Messung sichern" });
    await userEvent.type(field, "12,5");
    await userEvent.click(save);
    await screen.findByText(UNKNOWN_NOTE);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(screen.queryByText(UNKNOWN_NOTE)).toBeNull();
    await userEvent.type(field, "3");
    await userEvent.click(save);
    await screen.findByText(UNKNOWN_NOTE);
    await userEvent.type(field, "4");
    expect(screen.queryByText(UNKNOWN_NOTE)).toBeNull();
  });

  it("US-QS-32 · SG-BTN-01 the growth note's Schließen is a plain button without a border (a dismiss, FX-39 sweep 3)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    show();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await screen.findByText(UNKNOWN_NOTE);
    const close = screen.getByRole("button", { name: "Schließen" });
    expect(isPlain(close)).toBe(true);
    expect(hasOwnBorder(close)).toBe(false);
  });

  it("US-QS-15 · a save with Enter keeps the focus in Messwert, and the note sits below that field, not over it (issue 1644)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    show();
    const field = await screen.findByLabelText(/Messwert/);
    const wrapper = screen.getByRole("form", { name: "Messung erfassen" })
      .parentElement as HTMLElement;
    // The form starts at 100 px, the value field ends at 180 px: the note goes to 80 px below the form's top.
    vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue(rectAt(100, 400));
    vi.spyOn(field, "getBoundingClientRect").mockReturnValue(rectAt(150, 180));
    await userEvent.type(field, "12,5");
    // jsdom does not submit on Enter through the footer button (it sits outside the form); a browser sends the click of
    // the default button for that Enter, and that click moves no focus, so the test sends it the same way.
    fireEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await screen.findByText(UNKNOWN_NOTE);
    expect(document.activeElement).toBe(field);
    const card = document.querySelector<HTMLElement>('[data-slot="growth-note"]');
    expect(card?.style.top).toBe("80px");
  });

  it.each([360, 1024])(
    "US-QS-32 · SG-SHEET-04 at %i px the note without a focused field starts at the top of the form: the bar is the top bar of the sheet, outside the form",
    async (width) => {
      setViewportWidth(width);
      try {
        fakeServer();
        growth.moments = UNKNOWN_GROWTH;
        show();
        const field = await screen.findByLabelText(/Messwert/);
        const save = screen.getByRole("button", { name: "Messung sichern" });
        const wrapper = screen.getByRole("form", { name: "Messung erfassen" })
          .parentElement as HTMLElement;
        vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue(rectAt(100, 700));
        expect(wrapper.contains(save)).toBe(false);
        await userEvent.type(field, "12,5");
        field.blur();
        fireEvent.click(save);
        await screen.findByText(UNKNOWN_NOTE);
        const card = document.querySelector<HTMLElement>('[data-slot="growth-note"]');
        expect(card?.style.top).toBe("0px");
      } finally {
        setViewportWidth(360);
      }
    },
  );

  it("US-QS-15 · US-QS-32 the note is an overlay of the form that scrolls within 40 % of the window, also at 200 % text; the top bar of the sheet is outside it (issue 1644)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    show();
    const field = await screen.findByLabelText(/Messwert/);
    await userEvent.type(field, "12,5");
    const save = screen.getByRole("button", { name: "Messung sichern" });
    fireEvent.click(save);
    await screen.findByText(UNKNOWN_NOTE);
    const card = document.querySelector<HTMLElement>('[data-slot="growth-note"]');
    // The bar is the sheet's own, above the scroll region: nothing sticks and nothing paints over the note (SG-SHEET-04).
    expect(save.closest("[data-top-bar-trailing]")).not.toBeNull();
    expect(save.className.split(/\s+/)).not.toContain("sticky");
    expect(card?.contains(save)).toBe(false);
    expect(card?.className).toContain("z-[5]");
    expect(card?.className).toContain("max-h-[40vh]");
    expect(card?.className).toContain("overflow-y-auto");
  });

  it("US-QS-15 · the focus moving into the form outside the note (Tab into Datum) closes it (issue 1644)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    show();
    const field = await screen.findByLabelText(/Messwert/);
    await userEvent.type(field, "12,5");
    fireEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await screen.findByText(UNKNOWN_NOTE);
    await userEvent.tab();
    expect(screen.queryByText(UNKNOWN_NOTE)).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("Datum"));
  });

  it("US-QS-15 · Schließen gives the focus back to the field the note came from (issue 1644)", async () => {
    fakeServer();
    growth.moments = UNKNOWN_GROWTH;
    show();
    const field = await screen.findByLabelText(/Messwert/);
    await userEvent.type(field, "12,5");
    fireEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await screen.findByText(UNKNOWN_NOTE);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(screen.queryByText(UNKNOWN_NOTE)).toBeNull();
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

  it("US-WAC-01 · DS-26 the empty course offers an action that closes the course, the form with the value field stays in view", async () => {
    fakeServer();
    show();
    await openCourse();
    await userEvent.click(await screen.findByRole("button", { name: "Messung erfassen" }));
    // The course layer closes; the focus returns to its opener, the value field is right above the course (P-09).
    expect(await screen.findByLabelText(/Messwert \(/)).toBeTruthy();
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

describe("US-WAC-05 photo in the form and in the course", () => {
  it("US-WAC-05 a measurement with a photo shows the photo with alternative text in the course", async () => {
    fakeServer({ withPhoto: true });
    show();
    await fillValue("12,5");
    await save();
    await openEntries();
    expect(
      await screen.findByRole("img", { name: "Foto der Messung vom 01.10.2026" }),
    ).toBeTruthy();
  });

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
    expect(screen.getByRole("button", { name: "Messung sichern" }).hasAttribute("disabled")).toBe(
      true,
    );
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

  it("US-QS-07 taking a photo offers the camera: each photo field keeps an image picker without capture and has a camera button beside it (issue 1820)", async () => {
    setViewportWidth(1024);
    fakeServer({ existing: [measurement] });
    show();
    imageInput(await screen.findByLabelText("Foto wählen"));
    const cameras = () => screen.getAllByLabelText("Foto aufnehmen");
    expect(cameras()).toHaveLength(1);
    await openEntries();
    imageInput(
      within(await screen.findByRole("group", { name: /Foto hinzufügen/ })).getByLabelText(
        "Foto wählen",
      ),
    );
    expect(cameras().length).toBeGreaterThanOrEqual(1);
    for (const camera of cameras()) expect(camera.getAttribute("capture")).toBe("environment");
  });
});

describe("US-WAC-05 add or replace the photo of an existing measurement", () => {
  const exists = () =>
    response(409, { error: { code: "measurement.photo_exists", text: "raw server text" } });
  const pick = async (group: RegExp) =>
    userEvent.upload(
      within(await screen.findByRole("group", { name: group })).getByLabelText("Foto wählen"),
      IMAGE,
    );

  it("adds a photo to a measurement without one, for its date, without replace", async () => {
    setViewportWidth(1024);
    const { photoPosts } = fakeServer({ existing: [measurement] });
    show();
    await openEntries();
    await pick(/Foto hinzufügen/);
    await vi.waitFor(() => expect(photoPosts).toHaveLength(1));
    expect(photoPosts[0]?.url).toContain("date=2026-10-01");
    expect(photoPosts[0]?.url).not.toContain("replace");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("an existing photo is replaced only after confirmation (measurement.photo_exists)", async () => {
    setViewportWidth(1024);
    let calls = 0;
    const { photoPosts } = fakeServer({
      existing: [{ ...measurement, photo: "p.webp" }],
      photoSave: () =>
        ++calls === 1 ? exists() : response(201, { photo: "q.webp", replaced: true }),
    });
    show();
    await openEntries();
    await pick(/Foto ersetzen/);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain(ERROR_TEXTS["measurement.photo_exists"]);
    expect(photoPosts).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Foto ersetzen" }));
    await vi.waitFor(() => expect(photoPosts).toHaveLength(2));
    expect(photoPosts[1]?.url).toContain("replace=true");
  });

  it("cancelling the confirmation keeps the old photo and sends nothing more", async () => {
    setViewportWidth(1024);
    const { photoPosts } = fakeServer({
      existing: [{ ...measurement, photo: "p.webp" }],
      photoSave: exists,
    });
    show();
    await openEntries();
    await pick(/Foto ersetzen/);
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(photoPosts).toHaveLength(1);
  });

  it("another refusal shows the German text of its code and keeps the measurement (P-10)", async () => {
    setViewportWidth(1024);
    fakeServer({
      existing: [measurement],
      photoSave: () =>
        response(415, { error: { code: "media.type_unsupported", text: "raw server text" } }),
    });
    show();
    await openEntries();
    await pick(/Foto hinzufügen/);
    expect((await refusalAlert()).textContent).toContain(ERROR_TEXTS["media.type_unsupported"]);
  });

  it("only the latest measurement of a day offers the photo, because the server attaches it to that one (FR-WAC-07)", async () => {
    fakeServer({
      existing: [
        { ...measurement, id: "m2" },
        { ...measurement, id: "m1", value: 11 },
      ],
    });
    show();
    await openEntries();
    await screen.findAllByRole("heading", { level: 3 });
    expect(screen.getAllByRole("group", { name: /Foto hinzufügen/ })).toHaveLength(1);
  });

  it("US-QS-03 a lost answer to a photo, then the same file again: the keeper gets the normal success and no replace question", async () => {
    setViewportWidth(1024);
    // The server keeps one photo per measurement and answers a repeated key with the answer it stored (US-QS-03).
    // Its first answer is lost after the photo is stored, so the client sees a network error.
    const answered = new Set<string>();
    let hasPhoto = false;
    let answerLost = false;
    const { photoPosts, loads } = fakeServer({
      existing: [measurement],
      photoSave: async (key) => {
        if (key !== undefined && answered.has(key)) return response(201, { photo: "p.webp" });
        if (hasPhoto) return exists();
        hasPhoto = true;
        if (key !== undefined) answered.add(key);
        if (!answerLost) {
          answerLost = true;
          throw new TypeError("Failed to fetch");
        }
        return response(201, { photo: "p.webp" });
      },
    });
    show();
    await openEntries();
    await pick(/Foto hinzufügen/);
    await refusalAlert();
    const reloadsBefore = loads();
    await pick(/Foto hinzufügen/);
    await vi.waitFor(() => expect(photoPosts).toHaveLength(2));
    // The answer is handled once it has opened the replace question or reloaded the list after the saved photo.
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog") !== null || loads() > reloadsBefore).toBe(true),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(photoPosts[1]?.key).toBe(photoPosts[0]?.key);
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

  it("US-QS-32 an existing measurement's photo is the group 'Foto hinzufügen' with the input 'Foto wählen'", async () => {
    setViewportWidth(1024);
    fakeServer({ existing: [measurement] });
    show();
    await openEntries();
    const group = await screen.findByRole("group", { name: "Foto hinzufügen" });
    expect(within(group).getByLabelText("Foto wählen").getAttribute("type")).toBe("file");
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

  it("US-QS-32 · SG-SHEET-03 the course layer takes the place of the sheet while it is open, and the typed value is still there when it closes", async () => {
    fakeServer();
    show();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await openCourse();
    await screen.findByRole("dialog", { name: /Messverlauf/ });
    expect(screen.queryByRole("dialog", { name: "Messen" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    const field = (await screen.findByLabelText(/Messwert/)) as HTMLInputElement;
    expect(field.value).toBe("12,5");
  });
});
