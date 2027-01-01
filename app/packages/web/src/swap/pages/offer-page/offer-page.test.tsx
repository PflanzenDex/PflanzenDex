// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { filledIn, hasOwnBorder, isPlain } from "@/shared/ui/button.roles";
import { OfferPage } from "./offer-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const offer = (extra: Record<string, unknown> = {}) => ({
  id: "o1",
  specimenId: "s1",
  specimenName: "Haworthia",
  type: "cutting",
  mode: "swap",
  wish: "Ableger",
  note: "Gut bewurzelt",
  status: "open",
  createdAt: "2026-10-08T10:00:00.000Z",
  health: { treatmentOpen: false, lastTreated: { reason: "Wollläuse", doneAt: "2026-09-10" } },
  phase: "dormancy",
  ...extra,
});

function server(offers: unknown[] = [offer()]) {
  const state = { offers };
  const calls: { method: string; path: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      if (method === "POST") {
        calls.push({ method, path: u.pathname });
        state.offers = state.offers.map((o) => ({ ...(o as object), status: "withdrawn" }));
        return response(200, { status: "withdrawn" });
      }
      if (u.pathname === "/offers") return response(200, { offers: state.offers });
      if (u.pathname === "/specimens") return response(200, { specimens: [] });
      return response(404, {});
    }),
  );
  return calls;
}
const show = (offerId = "o1") =>
  render(
    <MemoryRouter>
      <OfferPage api="http://api" token={token} offerId={offerId} />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-14 issue 1697 a page of one entry of the exchange while it loads", () => {
  it("US-QS-14 · DS-52 · DS-56 shows at once one skeleton with one status that says what loads, and no shapeless loader", () => {
    server();
    show();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Eintrag wird geladen");
    expect(status.querySelector("svg")).toBeNull();
    // The state badge, the two lines of kind and facts, and the step of the page.
    expect(status.querySelectorAll("[data-skeleton-line]").length).toBeGreaterThan(1);
    expect(status.querySelector('[data-skeleton="badge"]')).not.toBeNull();
    expect(status.querySelector('[data-skeleton="action"]')?.className).toContain("h-11");
  });
});

describe("US-SOZ-08 the page of my offer, below the exchange", () => {
  it("US-QS-32 · #2050 the heading names the plant, the chevron leads back to 'Meine'", async () => {
    server();
    show();
    expect(await screen.findByRole("heading", { name: "Haworthia" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zurück zu Tauschbörse" }).getAttribute("href")).toBe(
      "/friends/exchange",
    );
  });

  it("US-SOZ-08 shows the state, the kind and mode, the wish, the note, the health details without agent and the dormancy phase", async () => {
    server();
    show();
    await screen.findByRole("heading", { name: "Haworthia" });
    const text = plain(document.body.textContent);
    expect(text).toContain("Offen");
    expect(text).toContain("Steckling · Tauschen");
    expect(text).toContain("Wunsch: Ableger");
    expect(text).toContain("Hinweis: Gut bewurzelt");
    expect(text).toContain("Zuletzt behandelt: Wollläuse, 10.09.2026");
    expect(text).toContain("Zurzeit in der Ruhephase.");
  });

  it("US-QS-32 · SG-BTN-01 · SG-BTN-02 F-0276 'Angebot zurückziehen' is the page's one button, plain, and nothing is filled", async () => {
    server();
    show();
    const withdraw = await screen.findByRole("button", { name: "Angebot zurückziehen" });
    expect(isPlain(withdraw)).toBe(true);
    expect(hasOwnBorder(withdraw)).toBe(false);
    expect(filledIn(document.body)).toEqual([]);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("US-SOZ-08 withdrawing keeps the offer readable as withdrawn and removes the button (P-10)", async () => {
    const calls = server();
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Angebot zurückziehen" }));
    expect(await screen.findByText("Das Angebot für Haworthia ist zurückgezogen.")).toBeTruthy();
    expect(calls).toEqual([{ method: "POST", path: "/offers/o1/withdraw" }]);
    expect(await screen.findByText("Zurückgezogen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /zurückziehen/ })).toBeNull();
  });

  it("a withdrawn or handed-over offer stays readable and has no button (P-10)", async () => {
    for (const status of ["withdrawn", "handed_over"]) {
      server([offer({ status })]);
      show();
      await screen.findByRole("heading", { name: "Haworthia" });
      expect(screen.queryAllByRole("button")).toEqual([]);
      cleanup();
    }
  });

  it("a reserved offer can be withdrawn too and says it is reserved", async () => {
    server([offer({ status: "reserved" })]);
    show();
    expect(await screen.findByText("Reserviert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Angebot zurückziehen" })).toBeTruthy();
  });

  it("an offer that is gone says so and offers the way back (P-09, P-10)", async () => {
    server();
    show("zzz");
    expect(await screen.findByText("Diesen Eintrag gibt es nicht mehr.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zur Tauschbörse" }).getAttribute("href")).toBe(
      "/friends/exchange",
    );
  });
});
