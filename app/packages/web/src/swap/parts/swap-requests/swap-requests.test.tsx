// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { FLAT_ROW, rowShape } from "../exchange-row/row-shape";
import { SwapRequests, waitingRequests } from "./swap-requests";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../../swap.de.json";
import { SwapRequestsSkeleton } from "./swap-requests.skeleton";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const side = (extra: Record<string, unknown> = {}) => ({
  swapId: "s1",
  role: "giver",
  otherName: "Ben",
  offerId: "o1",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  type: "cutting",
  mode: "swap",
  counterName: "Mein Haworthia",
  counterText: null,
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

function server(overview: { received?: unknown[]; sent?: unknown[] }) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      new URL(String(url)).pathname === "/swaps"
        ? response(200, { received: [], sent: [], ...overview })
        : response(404, {}),
    ),
  );
}
const show = () =>
  render(
    <MemoryRouter>
      <SwapRequests api="http://api" token={token} />
    </MemoryRouter>,
  );
const rowsOf = (list: HTMLElement) => Array.from(list.querySelectorAll("[data-object-row]"));
const title = (row: Element) => row.querySelector("[data-row-name]")?.textContent;
const meta = (row: Element) => plain(row.querySelector("[data-row-meta]")?.textContent);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-SOZ-10 the requests that wait (Anfragen)", () => {
  it("US-QS-32 · #2050 a request is a flat row: the species, one line with who asks, the kind and the mode, and its state as the trailing element", async () => {
    server({
      received: [side()],
      sent: [side({ swapId: "s2", role: "recipient", otherName: "Anna" })],
    });
    show();
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    const rows = rowsOf(list);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(rowShape(row)).toEqual(FLAT_ROW);
    expect(title(rows[0] as Element)).toBe("Echte Aloe");
    // The scientific name leads the meta line, in italics, under the German title (SG-TYPE-08, issue 2175).
    expect(meta(rows[0] as Element)).toBe("Aloe vera · Anfrage von Ben · Steckling · Tauschen");
    expect(meta(rows[1] as Element)).toBe("Aloe vera · Anfrage an Anna · Steckling · Tauschen");
    expect(within(rows[0] as HTMLElement).getByText("Aloe vera").tagName).toBe("I");
    expect(within(rows[0] as HTMLElement).getByText("Angefragt")).toBeTruthy();
  });

  it("US-QS-32 · #2050 a row opens the page of its request", async () => {
    server({ received: [side()], sent: [side({ swapId: "s2", role: "recipient" })] });
    show();
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    expect(
      within(list)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/friends/exchange/requests/s1", "/friends/exchange/requests/s2"]);
  });

  it("US-QS-32 · SG-BTN-02 F-0276 the list has no filled button: the actions are on the page of the request", async () => {
    server({
      received: [side(), side({ swapId: "a", status: "accepted" })],
      sent: [side({ swapId: "s2", role: "recipient" })],
    });
    show();
    await screen.findByRole("grid", { name: "Anfragen" });
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("US-QS-32 Q-148 F-0268 · a finished request (Übergeben, Abgelehnt, Zurückgezogen) is not in Anfragen: it is a row of Verlauf", async () => {
    server({
      received: [
        side({ swapId: "a" }),
        side({ swapId: "b", status: "handed_over" }),
        side({ swapId: "c", status: "declined", reason: "Zu klein" }),
        side({ swapId: "d", status: "canceled", cause: "friendship_ended" }),
      ],
      sent: [side({ swapId: "e", role: "recipient", status: "withdrawn" })],
    });
    show();
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    expect(
      within(list)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/friends/exchange/requests/a"]);
    for (const word of ["Übergeben", "Abgelehnt", "Zurückgezogen", "Abgebrochen"])
      expect(list.textContent).not.toContain(word);
  });

  it("US-QS-32 Q-148 F-0268 · the requests that wait for the keeper come first: a new request for my offer, then the confirmation of an accepted swap, then what waits for the friend", () => {
    const data = {
      received: [
        side({ swapId: "wait-friend", status: "accepted", confirmedGiver: true }),
        side({ swapId: "answer" }),
      ],
      sent: [
        side({ swapId: "asked", role: "recipient" }),
        side({ swapId: "confirm", role: "recipient", status: "accepted" }),
      ],
    };
    expect(waitingRequests(data as never).map((s) => s.swapId)).toEqual([
      "answer",
      "confirm",
      "wait-friend",
      "asked",
    ]);
  });

  it("US-QS-32 F-0268 · the trailing state of a request that waits for the keeper is a group badge, the others are outlined", async () => {
    server({
      received: [side({ swapId: "answer" })],
      sent: [side({ swapId: "asked", role: "recipient" })],
    });
    show();
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    const [mine, theirs] = rowsOf(list) as HTMLElement[];
    const badge = (row: HTMLElement) => within(row).getByText("Angefragt").className.split(/\s+/);
    expect(badge(mine as HTMLElement)).toContain("bg-secondary");
    expect(badge(theirs as HTMLElement)).toContain("bg-card");
  });

  it("US-QS-32 #2004 · long names and a narrow phone: the rows can shrink and wrap", async () => {
    server({
      received: [
        side({
          speciesGerman: "Dickblättrige Echte Aloe mit einem sehr langen Namen aus dem Katalog",
          otherName: "Dr Seed Zwei mit langem Namen",
        }),
      ],
    });
    show();
    const list = await screen.findByRole("grid", { name: "Anfragen" });
    const row = rowsOf(list)[0] as HTMLElement;
    expect(row.className).toMatch(/min-w-0|overflow-hidden/);
    expect(row.querySelector("[data-row-name]")?.className).toMatch(/break-words|\[overflow-wrap/);
  });

  it("US-QS-32 #2012 · P-09 without any swap it says so; with only finished ones it says nothing is open", async () => {
    server({});
    show();
    expect(await screen.findByText("Noch keine Anfrage.")).toBeTruthy();
    cleanup();
    server({ received: [side({ status: "declined" })] });
    show();
    expect(await screen.findByText("Keine offene Anfrage.")).toBeTruthy();
    expect(screen.queryByText("Noch keine Anfrage.")).toBeNull();
  });
});

describe("US-QS-14 issue 1697 · the swap requests show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <SwapRequestsSkeleton label={table["requests.loading"]} />,
      table["requests.loading"],
    ));
});
