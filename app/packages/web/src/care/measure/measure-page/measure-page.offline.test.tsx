// @vitest-environment jsdom
// US-QS-30: a measurement logged without a network waits on the device, the form resets and says it will be sent; with a
// chosen photo the save waits for a connection and says why.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { resetOutbox } from "@/shared/platform/outbox/outbox";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { MeasurePage } from "./measure-page";

const USER = "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web";
const specimen = { id: "e1", name: "Bogenhanf" };
const view = {
  specimenId: "e1",
  growthMeasure: "height",
  etiolationSigns: null,
  measurements: [],
  last: null,
  lastRating: null,
  growth: { count: 0, ratePerYear: null, trend: null, signal: null },
};

const posts: { body: Record<string, unknown>; key: string | undefined; auth: string }[] = [];

const stored = () =>
  Object.keys(localStorage)
    .filter((key) => key.startsWith("pflanzendex.outbox:A:"))
    .map((key) => JSON.parse(localStorage.getItem(key) ?? "null"));

const network = (value: boolean) =>
  act(async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value });
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });

function fakeServer() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method !== "POST") return new Response(JSON.stringify(view), { status: 200 });
      const headers = init.headers as Record<string, string>;
      posts.push({
        body: JSON.parse(String(init.body)),
        key: headers["Idempotency-Key"],
        auth: headers.Authorization ?? "",
      });
      return new Response(JSON.stringify({ id: "m1", date: "2026-12-25", value: 12.5 }), {
        status: 201,
      });
    }),
  );
}

async function show(token: () => Promise<string | undefined> = async () => "tok") {
  render(
    <MemoryRouter>
      <AnnouncerProvider>
        <MeasurePage
          api="http://api"
          token={token}
          specimen={specimen}
          onBack={vi.fn()}
          onDone={vi.fn()}
        />
      </AnnouncerProvider>
    </MemoryRouter>,
  );
  await screen.findByLabelText("Messwert");
}

const save = () => screen.getByRole("button", { name: "Messung sichern" });
/** The reason the form gives with a chosen photo: it names the way out, the button "Foto entfernen". */
const PHOTO_REASON =
  "Du bist offline. Mit Foto geht das erst wieder mit Verbindung. Nach „Foto entfernen“ wird die Messung später gesendet.";
const value = () => screen.getByLabelText<HTMLInputElement>("Messwert");
const said = () => plain(document.body.textContent ?? "");

beforeEach(() => {
  posts.length = 0;
  setViewportWidth(360);
  localStorage.setItem(USER, JSON.stringify({ access_token: "old", profile: { sub: "A" } }));
  fakeServer();
});

afterEach(async () => {
  cleanup();
  await resetOutbox();
  localStorage.clear();
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("US-QS-30 a measurement without a photo waits on the device", () => {
  it("US-QS-30 is kept with its day and its plant, the form resets and says it will be sent", async () => {
    await show();
    await network(false);
    await userEvent.type(value(), "12,5");
    await userEvent.click(save());
    await waitFor(() => expect(value().value).toBe(""));
    const [entry] = stored();
    expect(stored()).toHaveLength(1);
    expect(entry.request.method).toBe("POST");
    expect(entry.request.url).toBe("http://api/specimens/e1/measurements");
    expect(entry.request.body).toMatchObject({ value: 12.5, quality: "healthy" });
    expect(entry.request.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(plain(entry.label)).toMatch(
      /^Messung von „Bogenhanf“ eingetragen \(12,5 cm am \d{2}\.\d{2}\.\d{4}\)\.$/,
    );
    expect(said()).toMatch(
      /12,5 cm am \d{2}\.\d{2}\.\d{4} wird gesendet, sobald du wieder online bist\./,
    );
    expect(posts).toHaveLength(0);
  });

  it("US-QS-30 is sent once with its key when the network is back, and the form stops saying it waits", async () => {
    await show();
    await network(false);
    await userEvent.type(value(), "12,5");
    await userEvent.click(save());
    await waitFor(() => expect(stored()).toHaveLength(1));
    const [{ request }] = stored();
    await network(true);
    await waitFor(() => expect(stored()).toHaveLength(0));
    expect(posts).toHaveLength(1);
    expect(posts[0]?.key).toBe(request.key);
    expect(posts[0]?.auth).toBe("Bearer tok");
    await waitFor(() => expect(said()).not.toMatch(/wird gesendet, sobald/));
  });

  it("US-QS-30 two measurements wait as two entries, each with its own key", async () => {
    await show();
    await network(false);
    await userEvent.type(value(), "12,5");
    await userEvent.click(save());
    await waitFor(() => expect(value().value).toBe(""));
    await userEvent.type(value(), "13");
    await userEvent.click(save());
    await waitFor(() => expect(stored()).toHaveLength(2));
    const [first, second] = stored();
    expect(first.request.key).not.toBe(second.request.key);
  });

  it("US-QS-30 an expired sign-in does not stop it: no token is asked for to keep it", async () => {
    const token = vi.fn<() => Promise<string | undefined>>(async () => "tok");
    await show(token);
    await network(false);
    token.mockClear();
    token.mockResolvedValue(undefined);
    await userEvent.type(value(), "12,5");
    await userEvent.click(save());
    await waitFor(() => expect(stored()).toHaveLength(1));
    expect(token).not.toHaveBeenCalled();
    expect(said()).not.toContain("melde dich");
  });

  it("US-QS-30 the sheet says that changes wait while no photo is chosen", async () => {
    await show();
    await network(false);
    expect(said()).toContain("Du bist offline. Änderungen warten.");
    expect(save().getAttribute("aria-disabled")).not.toBe("true");
  });

  it("US-QS-30 with a chosen photo the save waits for a connection and says why", async () => {
    await show();
    await userEvent.click(screen.getByText("Mehr Angaben"));
    await userEvent.upload(
      screen.getByLabelText("Foto wählen"),
      new File(["x"], "p.jpg", { type: "image/jpeg" }),
    );
    await network(false);
    await userEvent.type(value(), "12,5");
    expect(save().getAttribute("aria-disabled")).toBe("true");
    expect(said()).toContain(PHOTO_REASON);
    const reasonId = save().getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(reasonId)?.textContent).toBe(PHOTO_REASON);
    await userEvent.click(save());
    expect(stored()).toHaveLength(0);
    expect(posts).toHaveLength(0);
  });

  it("US-QS-30 a chosen photo can be removed, and the measurement alone then waits", async () => {
    await show();
    await userEvent.click(screen.getByText("Mehr Angaben"));
    expect(screen.queryByRole("button", { name: "Foto entfernen" })).toBeNull();
    await userEvent.upload(
      screen.getByLabelText("Foto wählen"),
      new File(["x"], "p.jpg", { type: "image/jpeg" }),
    );
    await network(false);
    await userEvent.type(value(), "12,5");
    await userEvent.click(screen.getByRole("button", { name: "Foto entfernen" }));
    expect(screen.queryByRole("button", { name: "Foto entfernen" })).toBeNull();
    expect(said()).toContain("Kein Foto gewählt");
    expect(document.activeElement).toBe(screen.getByLabelText("Foto wählen"));
    expect(value().value).toBe("12,5");
    expect(save().getAttribute("aria-disabled")).not.toBe("true");
    expect(said()).not.toContain(PHOTO_REASON);
    await userEvent.click(save());
    await waitFor(() => expect(stored()).toHaveLength(1));
  });
});
