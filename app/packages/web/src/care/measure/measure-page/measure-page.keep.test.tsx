// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { MeasurePage } from "./measure-page";

// No growth moment is read: the announcement of a save is the confirmation alone.
vi.mock("@/achievements", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/achievements")>()),
  useGrowthMoments: () => null,
}));

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const saved = {
  id: "m1",
  specimenId: "e1",
  date: "2026-10-01",
  value: 12.5,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
};
const CONFLICT = {
  error: { code: "idempotency.key_conflict", text: "x", data: { saved } },
};
const CONFLICT_TEXT =
  "Gesichert ist: 12,5 cm am 01.10.2026. Deine Änderung ist noch nicht gesichert.";

type Call = { body: Record<string, unknown>; key: string | undefined; url: string };

/** The page's server: the first save loses its answer, the second one meets the key conflict, a PUT is the correction. */
function fakeServer(opts: { put?: () => Promise<Response>; conflict?: unknown } = {}) {
  const posts: Call[] = [];
  const puts: Call[] = [];
  let postCount = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const call = (): Call => ({
        url: String(url),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        key: (init?.headers as Record<string, string>)["Idempotency-Key"],
      });
      if (init?.method === "POST") {
        posts.push(call());
        postCount += 1;
        if (postCount === 1) throw new TypeError("Failed to fetch");
        if (postCount === 2) return response(409, opts.conflict ?? CONFLICT);
        return response(201, saved);
      }
      if (init?.method === "PUT") {
        const c = call();
        puts.push(c);
        return opts.put
          ? opts.put()
          : response(200, { ...saved, value: c.body["value"], date: c.body["date"] });
      }
      return response(200, {
        specimenId: "e1",
        growthMeasure: "height",
        etiolationSigns: null,
        measurements: [saved],
        last: saved,
        lastRating: "healthy",
        growth: { count: 1, ratePerYear: null, trend: null, signal: null },
      });
    }),
  );
  return { posts, puts };
}

const show = () =>
  render(
    <AnnouncerProvider>
      <MemoryRouter>
        <MeasurePage
          api="http://api"
          token={async () => "tok"}
          specimen={{ id: "e1", name: "Bogenhanf" }}
          onBack={vi.fn()}
          onDone={vi.fn()}
        />
      </MemoryRouter>
    </AnnouncerProvider>,
  );

/** The lost answer, then the keeper edits the value and taps again: the same key meets the saved measurement (US-QS-03). */
async function conflict(posts: Call[], value = "13", quality?: string) {
  await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
  await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
  await vi.waitFor(() => expect(posts).toHaveLength(1));
  await userEvent.clear(screen.getByLabelText(/Messwert/));
  await userEvent.type(screen.getByLabelText(/Messwert/), value);
  if (quality) await userEvent.selectOptions(screen.getByLabelText("Qualität"), quality);
  await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
  return screen.findByText(/Gesichert ist:/);
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-03 Änderung sichern: a key conflict of a measurement", () => {
  it('US-QS-03 offers "Änderung sichern" beside "Hinweis schließen"; it corrects the saved measurement under a fresh key, closes the banner and frees the held key', async () => {
    const { posts, puts } = fakeServer();
    show();
    const text = await conflict(posts);
    expect(plain(text.textContent)).toBe(CONFLICT_TEXT);
    const banner = screen.getByRole("alert");
    expect(within(banner).getByRole("button", { name: "Änderung sichern" })).toBeTruthy();
    expect(within(banner).getByRole("button", { name: "Hinweis schließen" })).toBeTruthy();
    await userEvent.click(within(banner).getByRole("button", { name: "Änderung sichern" }));
    await vi.waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]?.url).toBe("http://api/specimens/e1/measurements/m1");
    expect(puts[0]?.body).toMatchObject({ value: 13, date: posts[1]?.body["date"] });
    expect(puts[0]?.key).toBeTruthy();
    expect(puts[0]?.key).not.toBe(posts[0]?.key);
    // The banner is gone, the form is reset, and the correction is confirmed in place.
    await vi.waitFor(() => expect(screen.queryByText(/Gesichert ist:/)).toBeNull());
    expect((screen.getByLabelText(/Messwert/) as HTMLInputElement).value).toBe("");
    expect(await screen.findByText(/Gesichert: 13 cm am/)).toBeTruthy();
  });

  it("US-QS-03 after the correction the held key of the conflicted save is free: the next save is a fresh write", async () => {
    const { posts, puts } = fakeServer();
    show();
    await conflict(posts);
    await userEvent.click(screen.getByRole("button", { name: "Änderung sichern" }));
    await vi.waitFor(() => expect(puts).toHaveLength(1));
    await vi.waitFor(() => expect(screen.queryByText(/Gesichert ist:/)).toBeNull());
    await userEvent.type(screen.getByLabelText(/Messwert/), "14");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(3));
    expect(posts[2]?.key).not.toBe(posts[0]?.key);
    expect(posts[2]?.key).not.toBe(puts[0]?.key);
  });

  it("US-QS-03 a refused correction shows the German text of its code, keeps the banner, the input and the control (P-10)", async () => {
    const { posts, puts } = fakeServer({
      put: () => response(409, { error: { code: "measurement.exists", text: "raw" } }),
    });
    show();
    await conflict(posts);
    await userEvent.click(screen.getByRole("button", { name: "Änderung sichern" }));
    await vi.waitFor(() => expect(puts).toHaveLength(1));
    const banner = screen.getByRole("alert");
    expect(await within(banner).findByText(ERROR_TEXTS["measurement.exists"])).toBeTruthy();
    expect(within(banner).getByText(CONFLICT_TEXT)).toBeTruthy();
    expect(within(banner).queryByText("raw")).toBeNull();
    expect((screen.getByLabelText(/Messwert/) as HTMLInputElement).value).toBe("13");
    expect(within(banner).getByRole("button", { name: "Änderung sichern" })).toBeTruthy();
    // The held key of the save is still held until the keeper dismisses the banner.
    await userEvent.click(within(banner).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-03 a second tap while the correction runs sends it once", async () => {
    let answer: (r: Response) => void = () => undefined;
    const { posts, puts } = fakeServer({
      put: () => new Promise<Response>((resolve) => (answer = resolve)),
    });
    show();
    await conflict(posts);
    const control = screen.getByRole("button", { name: "Änderung sichern" });
    await userEvent.click(control);
    await userEvent.click(control);
    await vi.waitFor(() => expect(puts).toHaveLength(1));
    answer(new Response(JSON.stringify({ ...saved, value: 13 }), { status: 200 }));
    await vi.waitFor(() => expect(screen.queryByText(/Gesichert ist:/)).toBeNull());
    expect(puts).toHaveLength(1);
  });

  it("US-QS-03 a changed quality or note cannot be corrected: dismiss-only, and the banner says so (P-10)", async () => {
    const { posts, puts } = fakeServer();
    show();
    await conflict(posts, "13", "etiolated");
    expect(screen.queryByRole("button", { name: "Änderung sichern" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hinweis schließen" })).toBeTruthy();
    expect(
      screen.getByText("Qualität und Notiz der gesicherten Messung lassen sich nicht mehr ändern."),
    ).toBeTruthy();
    expect(puts).toHaveLength(0);
  });

  it("US-QS-03 a conflict that names no measurement stays dismiss-only", async () => {
    const { posts } = fakeServer({
      conflict: { error: { code: "idempotency.key_conflict", text: "x" } },
    });
    show();
    await userEvent.type(await screen.findByLabelText(/Messwert/), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    await userEvent.clear(screen.getByLabelText(/Messwert/));
    await userEvent.type(screen.getByLabelText(/Messwert/), "13");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Änderung sichern" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hinweis schließen" })).toBeTruthy();
  });
});
