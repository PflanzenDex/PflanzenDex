// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentTimeZone } from "../../../shared/data";
import { errorText, GENERIC_ERROR_TEXT } from "../../../shared/lib/error-text";
import { RequestPage } from "./request-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const CLOSED = "Diese Anfrage ist nicht mehr offen. Lade die Seite neu; es wurde nichts geändert.";

/** One side of a swap as the server sends it: by default the requester's own row of an open swap request. */
const side = (extra: Record<string, unknown> = {}) => ({
  swapId: "s1",
  role: "recipient",
  otherName: "Anna",
  offerId: "o1",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  type: "cutting",
  mode: "swap",
  counterName: "Haworthia",
  counterText: "Dazu ein Steckling",
  status: "requested",
  requestedAt: "2026-10-09T10:00:00.000Z",
  reason: null,
  cause: null,
  proposal: false,
  decidedAt: null,
  confirmedGiver: false,
  confirmedRecipient: false,
  specimenName: null,
  givenSpecimenId: null,
  receivedSpecimenId: null,
  handedOverAt: null,
  ...extra,
});

interface Seen {
  gets: { path: string; search: string }[];
  posts: { path: string; body: Record<string, unknown>; key: string | null }[];
}

function server(
  overview: { received?: unknown[]; sent?: unknown[] },
  post: () => Promise<Response> = () => response(200, { swapId: "s1", changed: true }),
) {
  const seen: Seen = { gets: [], posts: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (init?.method === "POST") {
        seen.posts.push({
          path: u.pathname,
          body: JSON.parse(String(init.body)),
          key: new Headers(init.headers).get("Idempotency-Key"),
        });
        return post();
      }
      seen.gets.push({ path: u.pathname, search: u.search });
      if (u.pathname === "/swaps") return response(200, { received: [], sent: [], ...overview });
      if (u.pathname === "/specimens")
        return response(200, {
          specimens: [
            { id: "m1", name: "Mein Haworthia", status: "plant" },
            { id: "m2", name: "Privat", status: "plant" },
            { id: "m3", name: "Alt", status: "archived" },
          ],
        });
      if (u.pathname === "/sharing")
        return response(200, { shared: [{ specimenId: "m1" }, { specimenId: "m3" }] });
      return response(404, {});
    }),
  );
  return seen;
}
const show = (swapId = "s1") =>
  render(
    <MemoryRouter>
      <RequestPage api="http://api" token={token} swapId={swapId} />
    </MemoryRouter>,
  );
const CHANGE = "Gegenangebot ändern: Echte Aloe";
const opener = () => screen.findByRole("button", { name: CHANGE });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-14 issue 1697 the choice of a counter-offer while it loads", () => {
  it("US-QS-14 · DS-52 · DS-56 shows the shape of the form with one status that says what loads", async () => {
    server({ sent: [side()] });
    const seen = vi.mocked(globalThis.fetch);
    const answer = seen.getMockImplementation() as typeof fetch;
    // The choices never arrive: the part stays in its loading state.
    seen.mockImplementation((url, init) =>
      new URL(String(url)).pathname === "/specimens"
        ? new Promise<Response>(() => undefined)
        : answer(url, init),
    );
    show();
    await userEvent.click(await opener());
    const status = await screen.findByRole("status", {}, { timeout: 3000 });
    expect(status.textContent).toContain("werden geladen");
    expect(status.querySelector('[data-skeleton="field"]')).not.toBeNull();
    expect(status.querySelectorAll('[data-skeleton="action"]')).toHaveLength(2);
  });
});

describe("US-SOZ-10 the requester changes the counter-offer of an open request", () => {
  it("US-SOZ-10 an open request of mine offers 'Gegenangebot ändern' as a 44 px button with the keyboard's focus ring", async () => {
    server({ sent: [side()] });
    show();
    const button = await opener();
    expect(button.textContent).toBe("Gegenangebot ändern");
    expect(button.className).toContain("min-h-[44px]");
    expect(button.className).toContain("focus-visible:ring-2");
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("US-SOZ-10 the keyboard reaches the action and opens the choice with Enter; the choice offers my friends-shared plants, 'Offen lassen' and the text", async () => {
    server({ sent: [side()] });
    show();
    const button = await opener();
    for (let i = 0; i < 4 && document.activeElement !== button; i++) await userEvent.tab();
    expect(document.activeElement).toBe(button);
    await userEvent.keyboard("{Enter}");
    const form = await screen.findByRole("form", { name: "Gegenangebot für Echte Aloe" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const select = within(form).getByLabelText("Eigene Pflanze als Gegenangebot");
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Offen lassen", "Mein Haworthia"]);
    expect((within(form).getByLabelText(/Was bietest du an/) as HTMLTextAreaElement).value).toBe(
      "Dazu ein Steckling",
    );
    expect(within(form).getByText("Das neue Gegenangebot ersetzt das bisherige.")).toBeTruthy();
  });

  it("US-SOZ-10 saving sends the whole counter-offer with an Idempotency-Key, says what happens next, reloads the request and returns the focus to the action", async () => {
    const seen = server({ sent: [side()] });
    show();
    await userEvent.click(await opener());
    const form = await screen.findByRole("form", { name: "Gegenangebot für Echte Aloe" });
    await userEvent.selectOptions(
      within(form).getByLabelText("Eigene Pflanze als Gegenangebot"),
      "Mein Haworthia",
    );
    await userEvent.clear(within(form).getByLabelText(/Was bietest du an/));
    await userEvent.type(within(form).getByLabelText(/Was bietest du an/), "Ein Ableger dazu");
    const swapReads = seen.gets.filter((g) => g.path === "/swaps").length;
    await userEvent.click(within(form).getByRole("button", { name: "Gegenangebot senden" }));
    expect(
      await screen.findByText("Dein Gegenangebot ist geändert. Die Anfrage bleibt offen."),
    ).toBeTruthy();
    expect(seen.posts).toEqual([
      {
        path: "/swaps/s1/counter",
        body: { counterSpecimenId: "m1", counterText: "Ein Ableger dazu" },
        key: expect.stringMatching(/\S/),
      },
    ]);
    await waitFor(() =>
      expect(seen.gets.filter((g) => g.path === "/swaps").length).toBeGreaterThan(swapReads),
    );
    expect(screen.queryByRole("form")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: CHANGE })),
    );
  });

  it("US-SOZ-10 'Offen lassen' without a text takes the counter-offer back: nothing is sent for either part", async () => {
    const seen = server({ sent: [side()] });
    show();
    await userEvent.click(await opener());
    const form = await screen.findByRole("form", { name: "Gegenangebot für Echte Aloe" });
    await userEvent.clear(within(form).getByLabelText(/Was bietest du an/));
    await userEvent.click(within(form).getByRole("button", { name: "Gegenangebot senden" }));
    await screen.findByText(/Dein Gegenangebot ist geändert/);
    expect(seen.posts[0]?.body).toEqual({});
  });

  it("US-SOZ-10 a change that repeats the stored counter-offer says that nothing changed", async () => {
    server({ sent: [side()] }, () => response(200, { swapId: "s1", changed: false }));
    show();
    await userEvent.click(await opener());
    await userEvent.click(await screen.findByRole("button", { name: "Gegenangebot senden" }));
    expect(
      await screen.findByText("Dein Gegenangebot ist unverändert. Die Anfrage bleibt offen."),
    ).toBeTruthy();
  });

  it("US-SOZ-10 'Abbrechen' closes the choice without a write and returns the focus to the action", async () => {
    const seen = server({ sent: [side()] });
    show();
    const button = await opener();
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("form")).toBeNull();
    expect(seen.posts).toEqual([]);
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("US-SOZ-10 a giver's proposal is not offered as my own text", async () => {
    server({
      sent: [side({ proposal: true, counterName: null, counterText: "Lieber eine Aloe" })],
    });
    show();
    await userEvent.click(await opener());
    const form = await screen.findByRole("form", { name: "Gegenangebot für Echte Aloe" });
    expect((within(form).getByLabelText(/Was bietest du an/) as HTMLTextAreaElement).value).toBe(
      "",
    );
  });
});

describe("US-SOZ-10 the refusals of a counter-offer change show by their code (P-10)", () => {
  it("US-SOZ-10 swap.counter_closed shows its German text, never the server's raw text, and keeps the choice open", async () => {
    server({ sent: [side()] }, () =>
      response(409, { error: { code: "swap.counter_closed", text: "raw server text" } }),
    );
    show();
    await userEvent.click(await opener());
    await userEvent.click(await screen.findByRole("button", { name: "Gegenangebot senden" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(CLOSED);
    expect(alert.textContent).toContain("es wurde nichts geändert");
    expect(alert.textContent).not.toContain("raw server text");
    expect(screen.getByRole("form", { name: "Gegenangebot für Echte Aloe" })).toBeTruthy();
  });

  it.each(["swap.counter_not_shared", "swap.friendship_ended", "specimen.not_found"])(
    "US-SOZ-10 %s is told by its own code",
    async (code) => {
      server({ sent: [side()] }, () => response(409, { error: { code, text: "raw server text" } }));
      show();
      await userEvent.click(await opener());
      await userEvent.click(await screen.findByRole("button", { name: "Gegenangebot senden" }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(errorText(code));
      expect(alert.textContent).not.toContain("raw server text");
      expect(alert.textContent).not.toBe(GENERIC_ERROR_TEXT);
    },
  );
});

describe("US-SOZ-10 where the action does not show", () => {
  it.each([
    ["accepted", { status: "accepted" }],
    ["declined", { status: "declined" }],
    ["canceled", { status: "canceled" }],
    ["withdrawn", { status: "withdrawn" }],
    ["handed over", { status: "handed_over" }],
    ["a gift", { mode: "gift", counterName: null, counterText: null }],
  ])("US-SOZ-10 a request that is %s has no 'Gegenangebot ändern'", async (_name, extra) => {
    server({ sent: [side(extra)] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.queryByRole("button", { name: /Gegenangebot ändern/ })).toBeNull();
  });

  it("US-SOZ-10 the giver of the request cannot change the counter-offer", async () => {
    server({ received: [side({ role: "giver", otherName: "Ben" })] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.queryByRole("button", { name: /Gegenangebot ändern/ })).toBeNull();
  });
});

describe("US-SOZ-10 the giver's card says when the counter-offer changed", () => {
  it("US-SOZ-10 'Gegenangebot geändert am <Datum>' shows on the received request, the date as a local calendar date", async () => {
    server({
      received: [side({ role: "giver", otherName: "Ben", counterChangedOn: "2026-10-17" })],
    });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.getByText("Gegenangebot geändert am 17.10.2026")).toBeTruthy();
    expect(screen.getByText("Gegenangebot: Haworthia")).toBeTruthy();
  });

  it("US-SOZ-10 there is no line when the counter-offer never changed (null) or the server sent none", async () => {
    for (const extra of [{ counterChangedOn: null }, {}]) {
      server({ received: [side({ role: "giver", otherName: "Ben", ...extra })] });
      show();
      await screen.findByRole("heading", { name: "Echte Aloe" });
      expect(document.body.textContent ?? "").not.toContain("Gegenangebot geändert");
      cleanup();
    }
  });

  it("US-SOZ-10 the requester's own page has no such line", async () => {
    server({ sent: [side({ counterChangedOn: "2026-10-17" })] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(document.body.textContent ?? "").not.toContain("Gegenangebot geändert");
  });

  it("US-SOZ-10 the request asks for the overview in the account's time zone (NFR-08)", async () => {
    const seen = server({ received: [side({ role: "giver", otherName: "Ben" })] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    const read = seen.gets.find((g) => g.path === "/swaps");
    expect(new URLSearchParams(read?.search).get("timeZone")).toBe(currentTimeZone());
  });
});
