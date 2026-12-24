// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AppRoutes } from "../../routes";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { UNKNOWN_SHEET_HOLD_MS } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-host";
import { UnlocksProvider, useUnlocks } from "./model/unlocks/unlocks";

// "Heute" is drawn as its frame and the ids of the tiles that the route hands it, so a test sees what the route wires in.
vi.mock("@/app/destinations/today-area/today-area", () => ({
  TodayArea: (props: {
    tiles?: readonly { id: string }[];
    withheld?: (item: { target: string }) => boolean;
  }) => (
    <LayerHost>
      <h1>Heute</h1>
      <ul>
        {props.tiles?.map((tile) => (
          <li key={tile.id} data-tile={tile.id} />
        ))}
      </ul>
      {/* Whether a task toward this target is left out, as the page asks the route (F-0099). */}
      {["wishlist", "equipment", "hints", "treatments"].map((target) => (
        <output key={target} data-withheld={target}>
          {String(props.withheld?.({ target }) ?? false)}
        </output>
      ))}
    </LayerHost>
  ),
}));

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const entry = (id: string, state: "open" | "locked") => ({
  id,
  state,
  announced: true,
  reasons: state === "locked" ? [{ kind: "specimens", needed: 5, have: 2 }] : [],
  ways: state === "locked" ? [{ kind: "add_specimens", missing: 3 }] : [],
  mayUnlockNow: state === "locked",
});

const renderAt = (path: string, functions: unknown[]) => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      new URL(String(url)).pathname === "/onboarding/unlocks"
        ? response(200, { functions })
        : response(200, { friends: [], incoming: [], outgoing: [] }),
    ),
  );
  return render(
    <MemoryRouter initialEntries={[path]}>
      <UnlocksProvider api="http://api.test" token={async () => "tok"}>
        <AppRoutes
          api="http://api.test"
          session={{ token: async () => "tok" } as never}
          account={{ id: "1" } as never}
          onOpen={() => undefined}
          handOver={{
            newSpecies: null,
            setNewSpecies: () => undefined,
            choose: () => undefined,
            toTheCatalog: () => undefined,
            toAddPlant: () => undefined,
            onCreated: () => undefined,
            startFromWish: () => undefined,
          }}
        />
      </UnlocksProvider>
    </MemoryRouter>,
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The page's own h1, not the one of the loading skeleton (issue 1097). */
const pageHeading = () =>
  waitFor(() => {
    const h = screen.getByRole("heading", { level: 1 });
    expect(h.hasAttribute("data-route-fallback")).toBe(false);
    return h;
  });

describe("US-ONB-05 routes of locked functions", () => {
  it("US-ONB-05 the address of a locked destination opens the lock page, never a blank page or a redirect", async () => {
    renderAt("/friends", [entry("friends", "locked")]);
    // The loading skeleton names the destination too (issue 1097); the lock page brings its own heading and button.
    expect(await screen.findByRole("button", { name: "Jetzt freischalten" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Freunde" })).toBeTruthy();
  });

  it("US-ONB-05 the exchange shows its own lock page while swapping is locked", async () => {
    renderAt("/friends/exchange", [entry("swapping", "locked")]);
    expect(await screen.findByRole("heading", { level: 1, name: "Tauschbörse" })).toBeTruthy();
  });

  it("US-ONB-05 / FR-ONB-06 with everything open (style many) the address opens the function as before", async () => {
    renderAt("/friends", [entry("friends", "open")]);
    await pageHeading();
    expect(screen.queryByRole("button", { name: "Jetzt freischalten" })).toBeNull();
    expect(screen.queryByText("Noch gesperrt")).toBeNull();
  });

  it("US-ONB-05 · FR-ONB-04 a usable target shows no locked row: the wishlist in the Sammlung opens without Noch gesperrt", async () => {
    renderAt("/collection?view=wishlist", [
      entry("wishlist", "locked"),
      entry("equipment", "locked"),
    ]);
    await pageHeading();
    expect(screen.queryByRole("link", { name: /Wunschliste: lege noch 3 Pflanzen an/ })).toBeNull();
    expect(screen.queryByText(/Noch gesperrt/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Geräte:/ })).toBeNull();
  });
});

describe("US-QS-32 · US-ONB-05 the layer of the news on Heute while Freunde is locked (F-0103)", () => {
  it("US-QS-32 /today?sheet=news names the lock of Freunde and leads to its lock page, it neither closes nor says the view does not exist", async () => {
    renderAt("/today?sheet=news", [entry("friends", "locked")]);
    const link = await screen.findByRole(
      "link",
      { name: "Jetzt freischalten" },
      { timeout: UNKNOWN_SHEET_HOLD_MS + 3000 },
    );
    expect(link.getAttribute("href")).toBe("/unlock/friends");
    expect(screen.getByRole("heading", { name: "Freunde: lege noch 3 Pflanzen an" })).toBeTruthy();
    expect(screen.queryByText("Diese Ansicht gibt es nicht")).toBeNull();
  }, 15_000);

  it("US-QS-32 the tile and the layer of the news are wired only while Freunde is open", async () => {
    const { container, unmount } = renderAt("/today", [entry("friends", "locked")]);
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    // The lock states arrive after the page: the tile leaves again once Freunde is known to be locked.
    await waitFor(() => expect(container.querySelector("[data-tile=news]")).toBeNull());
    unmount();
    const open = renderAt("/today", [entry("friends", "open")]);
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    await waitFor(() => expect(open.container.querySelector("[data-tile=news]")).not.toBeNull());
  });

  it("US-QS-32 while the lock states are still on their way nothing of the news is wired, so no request for a locked account goes out", async () => {
    let answer: (functions: unknown[]) => void = () => undefined;
    const unlocks = new Promise<unknown[]>((resolve) => (answer = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) =>
        new URL(String(url)).pathname === "/onboarding/unlocks"
          ? response(200, { functions: await unlocks })
          : response(200, { friends: [], incoming: [], outgoing: [] }),
      ),
    );
    const { container } = render(
      <MemoryRouter initialEntries={["/today"]}>
        <UnlocksProvider api="http://api.test" token={async () => "tok"}>
          <AppRoutes
            api="http://api.test"
            session={{ token: async () => "tok" } as never}
            account={{ id: "1" } as never}
            onOpen={() => undefined}
            handOver={{
              newSpecies: null,
              setNewSpecies: () => undefined,
              choose: () => undefined,
              toTheCatalog: () => undefined,
              toAddPlant: () => undefined,
              onCreated: () => undefined,
              startFromWish: () => undefined,
            }}
          />
        </UnlocksProvider>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    expect(container.querySelector("[data-tile=news]")).toBeNull();
    answer([entry("friends", "open")]);
    await waitFor(() => expect(container.querySelector("[data-tile=news]")).not.toBeNull());
  });
});

describe("US-QS-32 · F-0099 Heute leaves out a task that points into a function it calls locked", () => {
  const withheld = (container: HTMLElement, target: string) =>
    container.querySelector(`[data-withheld=${target}]`)?.textContent;

  it("US-QS-32 · F-0099 while the wishlist is locked no task leads there; the tasks of the other places stay", async () => {
    const { container } = renderAt("/today", [
      entry("wishlist", "locked"),
      entry("equipment", "open"),
    ]);
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    await waitFor(() => expect(withheld(container, "wishlist")).toBe("true"));
    expect(withheld(container, "equipment")).toBe("false");
    expect(withheld(container, "hints")).toBe("false");
    expect(withheld(container, "treatments")).toBe("false");
  });

  it("US-QS-32 · F-0099 once the wishlist is open its task shows, and a locked equipment holds its tasks back", async () => {
    const { container } = renderAt("/today", [
      entry("wishlist", "open"),
      entry("equipment", "locked"),
    ]);
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    await waitFor(() => expect(withheld(container, "equipment")).toBe("true"));
    expect(withheld(container, "wishlist")).toBe("false");
  });

  it("US-QS-32 · F-0099 a failed lock request holds nothing back: the lock is information, never a permission (FR-ONB-04)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(500, {})),
    );
    const { container } = render(
      <MemoryRouter initialEntries={["/today"]}>
        <UnlocksProvider api="http://api.test" token={async () => "tok"}>
          <AppRoutes
            api="http://api.test"
            session={{ token: async () => "tok" } as never}
            account={{ id: "1" } as never}
            onOpen={() => undefined}
            handOver={{
              newSpecies: null,
              setNewSpecies: () => undefined,
              choose: () => undefined,
              toTheCatalog: () => undefined,
              toAddPlant: () => undefined,
              onCreated: () => undefined,
              startFromWish: () => undefined,
            }}
          />
        </UnlocksProvider>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(withheld(container, "wishlist")).toBe("false");
  });
});

describe("US-ONB-05 · FR-ONB-04 the sections of Konto carry no lock row (F-0099)", () => {
  // The registry may stage these; their parts are usable, so no row above them says they are locked.
  const staged = ["care_rhythm", "anniversaries", "year_in_review", "ai_access"].map((id) =>
    entry(id, "locked"),
  );
  const reads: Record<string, unknown> = {
    "/achievements/settings": { calmMode: true },
    "/ai/connections": { connections: [] },
    "/ai/drafts": { drafts: [] },
    "/ai/tasks": { clientConnected: false, tasks: [] },
    "/ai/log": { log: [] },
    "/reminders": { reminders: [] },
    "/reminders/settings": {
      sendTime: "08:00",
      quietFrom: null,
      quietTo: null,
      paused: {},
      measurementDays: 30,
    },
    "/reminders/subscriptions": { subscriptions: [] },
    "/account/deletion": { requested: false },
    "/achievements": { calmMode: true },
    "/account/profile": { displayName: "Lena", timeZone: null, notifications: {} },
  };
  const account = { id: "1", displayName: "Lena", email: "lena@example.test" };

  beforeAll(async () => {
    setViewportWidth(390);
    await import("@/app/destinations/account-area/account-area"); // the section is a lazy part
  }, 30_000);

  /** Says once the lock states are in the views, so "no row" is not only "not yet". */
  function StatesThere() {
    return useUnlocks().entries.length > 0 ? <p>states there</p> : null;
  }

  it.each([
    // Calm mode: the achievement section draws no game part, so only a lock row could stand there.
    ["/account/achievements", "Erfolge und Rückblick", null],
    ["/account/ai-clients", "KI-Clients", /So verbindest du einen KI-Client/],
  ])(
    "US-ONB-05 · FR-ONB-04 %s shows no locked row and no Noch gesperrt",
    async (path, title, part) => {
      vi.stubGlobal(
        "fetch",
        vi.fn<typeof fetch>(async (url) => {
          const { pathname } = new URL(String(url));
          if (pathname === "/onboarding/unlocks") return response(200, { functions: staged });
          return response(200, reads[pathname] ?? {});
        }),
      );
      render(
        <MemoryRouter initialEntries={[path]}>
          <UnlocksProvider api="http://api.test" token={async () => "tok"}>
            <StatesThere />
            <AppRoutes
              api="http://api.test"
              session={{ token: async () => "tok" } as never}
              account={account as never}
              onOpen={() => undefined}
              handOver={{
                newSpecies: null,
                setNewSpecies: () => undefined,
                choose: () => undefined,
                toTheCatalog: () => undefined,
                toAddPlant: () => undefined,
                onCreated: () => undefined,
                startFromWish: () => undefined,
              }}
            />
          </UnlocksProvider>
        </MemoryRouter>,
      );
      await screen.findByRole("region", { name: title }, { timeout: 5000 });
      await screen.findByText("states there");
      // The part of the section is a lazy chunk: the rows would be drawn together with it.
      if (part) await screen.findByRole("button", { name: part }, { timeout: 5000 });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(screen.queryByText("Noch gesperrt")).toBeNull();
      expect(
        screen.queryByRole("link", {
          name: /(KI-Zugang|Pflegerhythmus|Jubiläen|Jahresrückblick):?/,
        }),
      ).toBeNull();
    },
  );
});
