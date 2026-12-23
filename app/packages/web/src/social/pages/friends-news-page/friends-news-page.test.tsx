// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { FriendsNewsListPage } from "./friends-news-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const ASOF = "2026-10-06T10:00:00.000Z";
const friend = { id: "f1", name: "Anna", since: ASOF, sharedSpecies: null };
const event = {
  friendId: "f1",
  friendName: "Anna",
  type: "new_species",
  speciesLatin: "Haworthia fasciata",
  speciesGerman: "Zebra-Haworthie",
  date: "2026-10-04",
  count: 1,
};
const feed = (events: unknown[], hint: { kind: string; text: string; nextAction: string }) => ({
  events,
  asOf: ASOF,
  hint,
});
const NEW = { kind: "new", text: "Das ist neu bei deinen Freunden.", nextAction: "Schau." };

/** The API below Freunde: the reads of `loadFriends`, the banner and the feed; `answerFeed` answers the feed each time. */
function server(answerFeed: () => Promise<Response>, friends: unknown[] = [friend]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      const path = new URL(String(url)).pathname;
      if (path === "/friends/requests") return response(200, { incoming: [], outgoing: [] });
      if (path === "/friends") return response(200, { friends });
      if (path === "/specimens") return response(200, { specimens: [] });
      if (path === "/sharing") return response(200, { shared: [] });
      if (path === "/feed/banner")
        return response(200, { firstVisit: false, count: 0, items: [], read: [], asOf: ASOF });
      if (path === "/feed") return answerFeed();
      return response(404, {});
    }),
  );
}

const view = () => (
  <MemoryRouter initialEntries={["/friends/news"]}>
    <FriendsNewsListPage api="http://api" token={token} />
  </MemoryRouter>
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-SOZ-05 US-QS-32 the page 'Neu bei Freunden' below Freunde", () => {
  it("US-SOZ-05 US-QS-32 lists the plants friends added as rows, each row opens that friend's collection, and the way back goes to Freunde", async () => {
    server(async () => response(200, feed([event], NEW)));
    render(view());
    const row = await screen.findByRole("link", { name: /Zebra-Haworthie/ });
    expect(row.getAttribute("href")).toBe("/friends/f1");
    expect(plain(row.textContent)).toContain("Anna");
    expect(screen.getByRole("heading", { level: 1, name: "Neu bei Freunden" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
  });

  it("US-SOZ-05 P-09 with no friend yet the page says so and leads to 'Freund hinzufügen', with no list", async () => {
    server(
      async () =>
        response(
          200,
          feed([], { kind: "no_friends", text: "Noch keine Freunde.", nextAction: "Lade ein." }),
        ),
      [],
    );
    render(view());
    expect(await screen.findByText("Noch keine Freunde.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Freund hinzufügen" }).getAttribute("href")).toBe(
      "/friends?sheet=add",
    );
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("US-QS-32 P-10 a failed load of the news says why in German, and 'Erneut versuchen' loads it again", async () => {
    let feedCalls = 0;
    server(async () => {
      feedCalls += 1;
      return feedCalls === 1 ? response(500, {}) : response(200, feed([event], NEW));
    });
    render(view());
    expect(
      await screen.findByText(
        "Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
      ),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("link", { name: /Zebra-Haworthie/ })).toBeTruthy();
    expect(feedCalls).toBe(2);
  });
});
