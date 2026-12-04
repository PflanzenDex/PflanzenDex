// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import {
  expectLargeTitle,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { FriendsPage } from "./friends-page";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · SG-HEAD-01 Freunde puts its title into the top bar", () => {
  it('US-QS-32 below md the page has one h1, "Freunde", in the bar, and the brand is not shown', () => {
    // The data never arrives: the title stands before it, as the page's header is outside the load frame.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    renderInTopBar(<FriendsPage api="http://api" token={async () => "tok"} />);
    expectLargeTitle("Freunde");
  });
});

const friend = {
  id: "f1",
  name: "Ben",
  since: "2026-10-06T12:00:00.000Z",
  sharedSpecies: null,
};

/** The reads of the page with `friends` as the list of friends; the rest is empty. */
function stubFriends(friends: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      const answers: Record<string, unknown> = {
        "/friends": { friends },
        "/friends/requests": { incoming: [], outgoing: [] },
        "/feed/banner": {
          firstVisit: false,
          count: 0,
          items: [],
          asOf: "2026-10-06T10:00:00.000Z",
        },
        "/exchange/offers": { offers: [] },
        "/exchange/match": { cards: [], entries: [] },
        "/specimens": { specimens: [] },
        "/sharing": { shared: [] },
        "/sharing/preview": { everythingPrivate: true, specimens: [] },
      };
      return new Response(JSON.stringify(answers[path] ?? {}), { status: 200 });
    }),
  );
}
const barOf = () => document.querySelector<HTMLElement>("[data-app-bar-slot]") as HTMLElement;
const showInBar = () =>
  renderInTopBar(
    <AnnouncerProvider>
      <FriendsPage api="http://api" token={async () => "tok"} />
    </AnnouncerProvider>,
  );

describe("US-QS-32 · SG-HEAD-05 the add action of Freunde is the '+' of the bar", () => {
  it("US-SOZ-01 · US-QS-32 · SG-HEAD-05 the bar holds the '+' named 'Freund hinzufügen' and the content holds no such button", async () => {
    stubFriends([friend]);
    showInBar();
    const plus = await within(barOf()).findByRole("button", { name: "Freund hinzufügen" });
    expect(plus.getAttribute("aria-haspopup")).toBe("dialog");
    const content = within(screen.getByRole("main"));
    expect(content.queryByRole("button", { name: "Freund hinzufügen" })).toBeNull();
    expect(content.queryByText("Freund hinzufügen")).toBeNull();
  });

  it("US-SOZ-01 · US-QS-32 · SG-HEAD-05 the '+' opens the layer, and closing it with Escape returns the focus to the '+'", async () => {
    stubFriends([friend]);
    showInBar();
    const plus = await within(barOf()).findByRole("button", { name: "Freund hinzufügen" });
    await userEvent.click(plus);
    expect(await screen.findByRole("dialog", { name: "Freund hinzufügen" })).toBeTruthy();
    expect(plus.getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(plus));
  });

  it("US-SOZ-01 · US-QS-32 · SG-STATE-01 without a friend the empty state carries the one action and the bar shows no '+'", async () => {
    stubFriends([]);
    showInBar();
    await screen.findByRole("heading", { name: "Noch keine Freunde" });
    expect(within(barOf()).queryByRole("button", { name: "Freund hinzufügen" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Freund hinzufügen" })).toHaveLength(1);
  });

  it("US-QS-32 · SG-HEAD-05 while the page loads the bar holds no '+', because the layer it opens is part of the loaded page", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    showInBar();
    expect(within(barOf()).queryByRole("button")).toBeNull();
  });
});
