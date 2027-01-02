// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  expectTitleInBar,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { MatchPage } from "./match";

// US-TAU-01 · US-QS-32 (#2931): "Mehr" on the match card is a page of its own below the deck, and Back returns to the same card.
// The deck stays mounted under the page, so its position and the undo of a Yes survive; these tests walk that path.

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const card = (n: number) => ({
  ownerName: `Ben${n}`,
  offerId: `o${n}`,
  specimenId: `s${n}`,
  type: "cutting",
  mode: "swap",
  wish: "Ein Ableger",
  note: "Gut bewurzelt",
  offeredAt: "2026-10-08T10:00:00.000Z",
  photosShared: false,
  specimenName: "Ableger",
  speciesLatin: `Aloe vera ${n}`,
  speciesGerman: `Echte Aloe ${n}`,
  health: { treatmentOpen: false, lastTreated: null },
  phase: "dormancy",
  lack: true,
  onWishlist: true,
  requested: false,
  reasons: [{ kind: "wishlist", species: `Aloe vera ${n}`, reasoning: null }],
  imageUrl: null,
  imageSourceUrl: null,
});

/** The deck of two offers; the paths of the writes are recorded, so a test sees what the undo of a Yes sent. */
function server() {
  const loads: string[] = [];
  const answers: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      if (u.pathname === "/exchange/match" && method === "GET") {
        loads.push(u.pathname);
        return response(200, { cards: [card(1), card(2)], entries: [], empty: null });
      }
      if (u.pathname.endsWith("/answer")) {
        answers.push(`${method} ${u.pathname.split("/")[3]}`);
        return method === "DELETE"
          ? response(200, { undone: true })
          : response(200, { answeredOn: "2026-10-18" });
      }
      if (u.pathname.endsWith("/yes")) {
        answers.push(`${method} ${u.pathname.split("/")[3]} yes`);
        return method === "DELETE"
          ? response(200, { undone: true })
          : response(201, { outcome: "requested", swapId: "sw1" });
      }
      return response(404, {});
    }),
  );
  return { loads, answers };
}

/** The address of the router and a button that steps back in its history, as the system Back does. */
function History() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="where">{pathname}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        System Back
      </button>
    </>
  );
}
const where = () => screen.getByTestId("where").textContent;

const open = (entry = "/friends/match") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <MatchPage api="http://api" token={token} />
      <History />
    </MemoryRouter>,
  );
const press = (name: RegExp | string) => userEvent.click(screen.getByRole("button", { name }));
const front = () => screen.findByRole("article");
/** The card the deck shows now: the h2 of the one article. */
const frontTitle = async () => (await front()).querySelector("h2")?.textContent;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-TAU-01 · US-QS-32 'Mehr' on the match card opens a page, not a sheet", () => {
  it("US-QS-32 'Mehr' pushes /friends/match/card/<offerId>: the card title is the one h1, the details are sections, nothing is a dialog", async () => {
    server();
    open();
    await front();
    await press("Mehr: Echte Aloe 1");
    expect(where()).toBe("/friends/match/card/o1");
    expect(await screen.findByRole("heading", { level: 1, name: "Echte Aloe 1" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "Gesundheit" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    // The deck is still there under the page, hidden from the keeper and from assistive technology.
    expect(document.querySelector("article[aria-labelledby='match-title']")).not.toBeNull();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("US-QS-32 the deck stays on its card: Back of the system returns to the same card and asks the server nothing more", async () => {
    const calls = server();
    open();
    await front();
    await press(/^Ablehnen:/);
    await waitFor(async () => expect(await frontTitle()).toBe("Echte Aloe 2"));
    await press("Mehr: Echte Aloe 2");
    await screen.findByRole("heading", { level: 1, name: "Echte Aloe 2" });
    await press("System Back");
    expect(where()).toBe("/friends/match");
    expect(await frontTitle()).toBe("Echte Aloe 2");
    expect(screen.getByText("Karte 2 von 2")).toBeTruthy();
    expect(calls.loads).toHaveLength(1);
  });

  it("US-QS-32 · SG-NAV-05 the chevron of the page goes one entry back to the same card, named after the deck", async () => {
    server();
    open();
    await front();
    await press(/^Ablehnen:/);
    await waitFor(async () => expect(await frontTitle()).toBe("Echte Aloe 2"));
    await press("Mehr: Echte Aloe 2");
    await screen.findByRole("heading", { level: 1, name: "Echte Aloe 2" });
    await press("Zurück zu Passende Angebote");
    expect(where()).toBe("/friends/match");
    expect(await frontTitle()).toBe("Echte Aloe 2");
    expect(screen.getByText("Karte 2 von 2")).toBeTruthy();
  });

  it("US-TAU-02 the undo of the Yes before survives the visit to the page of the next card, and is no button of that page", async () => {
    const calls = server();
    open();
    await front();
    await press(/^Anfragen:/);
    await waitFor(async () => expect(await frontTitle()).toBe("Echte Aloe 2"));
    await press("Mehr: Echte Aloe 2");
    await screen.findByRole("heading", { level: 1, name: "Echte Aloe 2" });
    expect(screen.queryByRole("button", { name: "Anfrage zurücknehmen" })).toBeNull();
    await press("System Back");
    await press("Anfrage zurücknehmen");
    await waitFor(async () => expect(await frontTitle()).toBe("Echte Aloe 1"));
    expect(calls.answers).toEqual(["POST o1 yes", "DELETE o1 yes"]);
  });

  it("US-QS-32 · SG-NAV-05 a page opened by a direct link loads the deck once; its chevron replaces the page by the deck, which starts on its first card", async () => {
    const calls = server();
    open("/friends/match/card/o2");
    expect(await screen.findByRole("heading", { level: 1, name: "Echte Aloe 2" })).toBeTruthy();
    await press("Zurück zu Passende Angebote");
    expect(where()).toBe("/friends/match");
    expect(await frontTitle()).toBe("Echte Aloe 1");
    expect(calls.loads).toHaveLength(1);
  });

  it("US-QS-32 · SG-NAV-09 · P-10 an offer that is not in the deck says so with the way back, and the way back shows the deck", async () => {
    server();
    open("/friends/match/card/zzz");
    expect(await screen.findByText("Diesen Eintrag gibt es nicht mehr.")).toBeTruthy();
    expect(where()).toBe("/friends/match/card/zzz");
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Passende Angebote" }));
    expect(where()).toBe("/friends/match");
    expect(await frontTitle()).toBe("Echte Aloe 1");
  });
});

describe("US-QS-32 · SG-HEAD-01 below md the one title in the top bar is the one of the page that shows", () => {
  it("US-QS-32 the page's title takes the bar while it shows, the deck's title takes it back when the page closes", async () => {
    server();
    renderInTopBar(<MatchPage api="http://api" token={token} />, "/friends/match");
    await front();
    expectTitleInBar("Passende Angebote", "Zurück zur Tauschbörse");
    await press("Mehr: Echte Aloe 1");
    await screen.findByRole("heading", { level: 1, name: "Echte Aloe 1" });
    expectTitleInBar("Echte Aloe 1", "Zurück zu Passende Angebote");
    await press("Zurück zu Passende Angebote");
    await front();
    expectTitleInBar("Passende Angebote", "Zurück zur Tauschbörse");
  });
});
