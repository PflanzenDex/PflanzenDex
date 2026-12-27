// @vitest-environment jsdom
// US-QS-32 and SG-FORM-06 (issue 2838): a complete save closes the measure view (`onDone`); a refusal and a refused photo
// keep it. The wiring of the close, with its focus and history, is in the collection area's tests.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { resetOutbox } from "@/shared/platform/outbox/outbox";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { MeasurePage } from "./measure-page";

// No growth moment is read: what is said of a save is its confirmation alone.
vi.mock("@/achievements", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/achievements")>()),
  useGrowthMoments: () => null,
  useReadGrowthNote: () => async () => null,
}));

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
const row = {
  id: "m1",
  specimenId: "e1",
  date: "2026-10-01",
  value: 12.5,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
};
const SAVED = "Gesichert: 12,5 cm am 01.10.2026.";

const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/** The page's server: `save` answers the measurement, `photo` the upload of its picture. */
function fakeServer(
  answers: {
    save?: () => Response | Promise<Response>;
    photo?: () => Response | Promise<Response>;
  } = {},
) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      if (init?.method !== "POST") return response(200, view);
      if (String(url).includes("/measurements/photo"))
        return (answers.photo ?? (() => response(201, {})))();
      return (answers.save ?? (() => response(201, row)))();
    }),
  );
}

const onDone = vi.fn();
const onSaved = vi.fn();

async function show() {
  const result = render(
    <MemoryRouter>
      <AnnouncerProvider>
        <MeasurePage
          api="http://api"
          token={async () => "tok"}
          specimen={specimen}
          onBack={vi.fn()}
          onDone={onDone}
          onSaved={onSaved}
        />
      </AnnouncerProvider>
    </MemoryRouter>,
  );
  await userEvent.type(await screen.findByLabelText("Messwert"), "12,5");
  return result;
}

const pickPhoto = () =>
  userEvent.upload(
    screen.getByLabelText("Foto wählen"),
    new File(["x"], "p.jpg", { type: "image/jpeg" }),
  );
const save = () => userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
const said = () => plain(document.body.textContent ?? "");

beforeEach(() => {
  onDone.mockClear();
  onSaved.mockClear();
  setViewportWidth(360);
});

afterEach(async () => {
  cleanup();
  await resetOutbox();
  localStorage.clear();
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  vi.unstubAllGlobals();
});

describe("US-WAC-01 · US-QS-32 a complete save closes the measure view (issue 2838)", () => {
  it("US-WAC-01 closes once after the measurement is stored, and says the confirmation; no settle is needed", async () => {
    fakeServer();
    await show();
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(said()).toContain(SAVED));
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("US-WAC-06 closes only after the photo is stored", async () => {
    let store: (answer: Response) => void = () => {};
    fakeServer({ photo: () => new Promise<Response>((done) => (store = done)) });
    await show();
    await pickPhoto();
    await save();
    await screen.findByText("Foto wird gesichert …");
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => store(response(201, {})));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("US-WAC-06 P-10 a refused photo keeps the view with its alert and settles the stored input", async () => {
    fakeServer({ photo: () => response(413, { error: { code: "media.too_large", text: "x" } }) });
    await show();
    await pickPhoto();
    await save();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Die Messung ist gesichert, das Foto nicht.",
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("US-QS-32 a refused save keeps the view with the input", async () => {
    fakeServer({ save: () => response(500, { error: { code: "server.error", text: "x" } }) });
    await show();
    await save();
    await screen.findByRole("alert");
    expect(screen.getByLabelText<HTMLInputElement>("Messwert").value).toBe("12,5");
    expect(onDone).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("US-QS-30 closes when the measurement is kept on the device without a network", async () => {
    localStorage.setItem(USER, JSON.stringify({ access_token: "old", profile: { sub: "A" } }));
    fakeServer();
    await show();
    await act(async () => {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
      window.dispatchEvent(new Event("offline"));
    });
    await save();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("US-WAC-06 P-10 a photo refused after the person has left is said, and nothing is settled", async () => {
    let store: (answer: Response) => void = () => {};
    fakeServer({ photo: () => new Promise<Response>((done) => (store = done)) });
    const announced: string[] = [];
    const watch = new MutationObserver(() => void announced.push(said()));
    const result = await show();
    await pickPhoto();
    await save();
    await screen.findByText("Foto wird gesichert …");
    // The person closes the view; the upload goes on.
    result.rerender(
      <MemoryRouter>
        <AnnouncerProvider>
          <p>Seite darunter</p>
        </AnnouncerProvider>
      </MemoryRouter>,
    );
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    await act(async () => store(response(413, { error: { code: "media.too_large", text: "x" } })));
    await waitFor(() =>
      expect(announced.join(" ")).toContain("Die Messung ist gesichert, das Foto nicht."),
    );
    watch.disconnect();
    expect(onSaved).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
