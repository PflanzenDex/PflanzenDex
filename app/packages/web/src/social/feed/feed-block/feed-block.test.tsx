// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedBlock } from "./feed-block";
import { setMarkFailure } from "../friends-banner/mark-failure";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import { filledIn, hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import table from "../../social.de.json";
import { FeedSkeleton } from "./feed-block.skeleton";
import { plain } from "@/shared/testing/plain-text";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { setViewportWidth } from "@/shared/testing/viewport-mock";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
/** The address of the page, so a test sees which page a link opens (US-QS-32). */
const Where = () => <span data-testid="where">{useLocation().search}</span>;
const friends = [
  { id: "f1", name: "Anna" },
  { id: "f2", name: null },
];
const event = (extra: Record<string, unknown> = {}) => ({
  friendId: "f1",
  friendName: "Anna",
  type: "new_species",
  speciesLatin: "Haworthia fasciata",
  speciesGerman: "Zebra-Haworthie",
  date: "2026-10-04",
  count: 1,
  ...extra,
});
const feed = (
  events: unknown[],
  hint = { kind: "new", text: "Das ist neu bei deinen Freunden.", nextAction: "Schau." },
) => ({ events, asOf: "2026-10-06T10:00:00.000Z", hint });
const item = (extra: Record<string, unknown> = {}) => ({
  friendId: "f1",
  friendName: "Anna",
  speciesLatin: "Haworthia fasciata",
  speciesGerman: "Zebra-Haworthie",
  count: 1,
  ...extra,
});
const banner = (items: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  firstVisit: false,
  count: items.length,
  items,
  read: [],
  asOf: "2026-10-06T10:00:00.000Z",
  ...extra,
});

/** One fake API: the feed, the banner and the mark; the calls are kept for the asserts. */
function server(feedBody: unknown, bannerBody: unknown = banner()) {
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === "/feed/seen") return response(200, { seenAt: "2026-10-06T10:00:00.000Z" });
    if (path === "/feed/banner") return response(200, bannerBody);
    void init;
    return response(200, feedBody);
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const feedCall = (fetchFn: ReturnType<typeof server>) =>
  fetchFn.mock.calls
    .map(([u]) => new URL(String(u)))
    .filter((u) => u.pathname === "/feed")
    .at(-1) as URL;

const view = (props: { friends?: typeof friends } = {}) => (
  <MemoryRouter>
    <Where />
    <FeedBlock api="http://api" token={token} friends={props.friends ?? friends} />
  </MemoryRouter>
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setMarkFailure(null);
});

describe("US-QS-32 F-0257 the news are one list, what is new is marked in it", () => {
  it("US-QS-32 F-0257 an event stands once: no banner above it, the new row is in 'Neu seit deinem letzten Besuch'", async () => {
    server(
      feed([
        event(),
        event({
          friendId: "f2",
          friendName: "Ben",
          speciesLatin: "Aloe vera",
          speciesGerman: "Aloe",
        }),
      ]),
      banner([item()]),
    );
    render(view());
    const heading = await screen.findByRole("heading", { name: /^Neu seit deinem letzten Besuch/ });
    const section = heading.closest("[data-group-key]") as HTMLElement;
    expect(within(section).getAllByRole("link")).toHaveLength(1);
    expect(within(section).getByRole("link", { name: /Zebra-Haworthie/ })).toBeTruthy();
    // The same plant is not told a second time, and the banner sentence is gone.
    expect(screen.getAllByText(/Zebra-Haworthie/)).toHaveLength(1);
    expect(screen.queryByText(/Freunde haben/)).toBeNull();
    expect(
      screen.queryByRole("region", { name: "Neu bei Freunden seit deinem letzten Besuch" }),
    ).toBeNull();
    // What was seen before stands in its own section.
    const read = screen.getByRole("heading", { name: /^Gelesen/ }).closest("[data-group-key]");
    expect(within(read as HTMLElement).getByRole("link", { name: /Aloe/ })).toBeTruthy();
  });

  it("US-QS-32 Q-60 a row names the species, the friend and a relative date, and opens the friend's collection with a chevron", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-06T10:05:00Z"));
    server(feed([event()]), banner([item()]));
    render(view());
    const row = await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    expect(row.getAttribute("href")).toBe("/friends/f1");
    expect(plain(row.textContent)).toContain("Zebra-Haworthie");
    // "vor 2 Tagen", not "04.10.2026" (SG-FMT-01, F-0017).
    expect(plain(row.textContent)).toContain("Anna · Neue Art gefangen · vor 2 Tagen");
    expect(row.textContent).not.toContain("04.10.2026");
    expect(row.querySelector("svg")).not.toBeNull();
  });

  it("US-QS-32 Q-60 one row per friend and species, the newest event leads", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-06T10:05:00Z"));
    server(
      feed([
        event({ type: "potted", date: "2026-10-05" }),
        event({ type: "new_species", date: "2026-09-30" }),
      ]),
    );
    render(view());
    const links = await screen.findAllByRole("link", { name: /Zebra-Haworthie/ });
    expect(links).toHaveLength(1);
    expect(plain(links[0]?.textContent)).toContain("Eingetopft · gestern");
  });

  it("US-QS-32 F-0257 a new plant with no event of the period still has its row (P-10); a count from two plants on", async () => {
    server(
      feed([]),
      banner([item({ speciesLatin: "Alocasia", speciesGerman: "Pfeilblatt", count: 2 })]),
    );
    render(view());
    const row = await screen.findByRole("link", { name: /Pfeilblatt/ });
    expect(plain(row.textContent)).toContain("2 ×");
    expect(plain(row.textContent)).toContain("Anna");
  });

  it("US-QS-32 Q-59 the list is of the last 14 days, and the filters send their choice to the server", async () => {
    const fetchFn = server(feed([event()]));
    render(view());
    await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    expect(feedCall(fetchFn).searchParams.get("days")).toBe("14");
    expect(feedCall(fetchFn).searchParams.get("timeZone")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Filter (0)" }));
    await userEvent.selectOptions(screen.getByLabelText("Freund"), "f1");
    await userEvent.click(screen.getByRole("checkbox", { name: "Nur neue Arten" }));
    await userEvent.selectOptions(screen.getByLabelText("Zeitraum"), "7");
    await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    const q = feedCall(fetchFn).searchParams;
    expect([q.get("friend"), q.get("onlyNewSpecies"), q.get("days")]).toEqual(["f1", "true", "7"]);
    expect(screen.getByRole("button", { name: "Filter (3)" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
  });

  it("US-QS-32 F-0257 the filters stay in place while another choice loads, so the focus is not lost", async () => {
    server(feed([event()]));
    render(view());
    await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    await userEvent.click(screen.getByRole("button", { name: "Filter (0)" }));
    const select = screen.getByLabelText("Zeitraum");
    await userEvent.selectOptions(select, "30");
    expect(screen.getByLabelText("Zeitraum")).toBe(select);
  });

  it("US-QS-32 Q-59 leaving the page marks what it showed as read, up to the instant of its copy", async () => {
    const fetchFn = server(feed([event()]), banner([item()]));
    const { unmount } = render(view());
    await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    const marks = () => fetchFn.mock.calls.filter(([u]) => String(u).endsWith("/feed/seen"));
    expect(marks()).toHaveLength(0);
    unmount();
    await vi.waitFor(() => expect(marks()).toHaveLength(1));
    expect(JSON.parse(String(marks()[0]?.[1]?.body))).toEqual({ upTo: "2026-10-06T10:00:00.000Z" });
  });

  it("US-QS-32 · SG-FEED-01 · P-10 a failed mark of an earlier visit shows as an alert above the list, no toast, and its close removes it", async () => {
    server(feed([event()]), banner([item()]));
    act(() => setMarkFailure("Die Neuigkeiten sind nicht als gelesen markiert, sie bleiben neu."));
    render(view());
    await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("nicht als gelesen markiert");
    expect(alert.closest(".fixed")).toBeNull();
    await userEvent.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-32 F-0258 there is no hint, no instruction and no 'Stand', also for an old copy", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-06T10:05:00Z"));
    server({ ...feed([event()]), asOf: "2026-10-01T10:00:00.000Z" }, banner([item()]));
    render(view());
    await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    expect(screen.queryByText(/Stand/)).toBeNull();
    expect(screen.queryByText("Das ist neu bei deinen Freunden.")).toBeNull();
    expect(screen.queryByText("Schau.")).toBeNull();
    expect(screen.queryByText(/Beim Schließen/)).toBeNull();
  });
});

describe("US-QS-32 F-0258 · Q12 an empty list is one line and one tinted action, with no filter over it", () => {
  it("US-QS-32 F-0258 P-09 no friend yet: 'Noch keine Freunde.' and 'Freund hinzufügen', no filter, no list", async () => {
    server(feed([], { kind: "no_friends", text: "Noch keine Freunde.", nextAction: "Lade ein." }));
    render(view({ friends: [] }));
    expect(await screen.findByText("Noch keine Freunde.")).toBeTruthy();
    const add = screen.getByRole("link", { name: "Freund hinzufügen" });
    expect(add.getAttribute("href")).toBe("/friends?sheet=add");
    expect(isTinted(add)).toBe(true);
    await userEvent.click(add);
    expect(screen.getByTestId("where").textContent).toBe("?sheet=add");
    expect(screen.queryByRole("button", { name: /^Filter/ })).toBeNull();
    expect(screen.queryByText("Lade ein.")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("US-QS-32 F-0258 P-09 friends share nothing: 'Selbst etwas teilen' leads to what friends see, no filter", async () => {
    server(
      feed([], {
        kind: "nothing_shared",
        text: "Deine Freunde teilen noch nichts.",
        nextAction: "Bitte sie.",
      }),
    );
    render(view());
    expect(await screen.findByText("Deine Freunde teilen noch nichts.")).toBeTruthy();
    const share = screen.getByRole("link", { name: "Selbst etwas teilen" });
    expect(share.getAttribute("href")).toBe("/friends/sharing");
    expect(isTinted(share)).toBe(true);
    expect(screen.queryByRole("button", { name: /^Filter/ })).toBeNull();
    expect(screen.queryByText("Bitte sie.")).toBeNull();
  });

  it("US-QS-32 P-09 nothing new in the period: the line stays and the filter is the way on", async () => {
    server(
      feed([], {
        kind: "nothing_new",
        text: "Nichts Neues in diesem Zeitraum.",
        nextAction: "Filter.",
      }),
    );
    render(view());
    expect(await screen.findByText("Nichts Neues in diesem Zeitraum.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter (0)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Freund hinzufügen" })).toBeNull();
  });
});

describe("US-QS-14 issue 1697 · the feed shows its shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(<FeedSkeleton label={table["feed.loading"]} />, table["feed.loading"]));
});

describe("US-QS-32 · SG-BTN-01 the feed's actions are tinted, not outlined (owner decision 2026-11-16)", () => {
  it("US-QS-32 · SG-BTN-01 'Filter (n)' is a tinted button without a border, and the list has no filled button", async () => {
    server(feed([event()]));
    render(view());
    const filter = await screen.findByRole("button", { name: "Filter (0)" });
    expect(isTinted(filter)).toBe(true);
    expect(hasOwnBorder(filter)).toBe(false);
    expect(filledIn(document.body)).toHaveLength(0);
  });
});

describe("US-QS-15 SG-TYPE-05 the line under a row breaks only between its parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the friend, the kind and the date are one part each", async () => {
    setViewportWidth(360);
    server(
      feed([
        event(),
        event({
          friendId: "f2",
          friendName: null,
          type: "new_cutting",
          date: null,
          speciesLatin: "Aloe vera",
          speciesGerman: "Aloe",
        }),
      ]),
    );
    render(view());
    const rows = await screen.findAllByRole("link", { name: /Haworthie|Aloe/ });
    // The species is titled by its German name, so its scientific name leads the meta line (SG-TYPE-08).
    expectWholeParts(rows[0] as HTMLElement, [
      "Haworthia fasciata ·",
      /^Anna ·$/,
      "Neue Art gefangen ·",
      /^vor \d+ Tagen$|^\d\d\.\d\d\.\d{4}$/,
    ]);
    expectWholeParts(rows[1] as HTMLElement, [
      "Aloe vera ·",
      "Name unbekannt ·",
      "Neuer Steckling ·",
      "Datum unbekannt",
    ]);
  });
});
