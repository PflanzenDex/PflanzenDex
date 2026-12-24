// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppShell } from "../../frame/app-shell/app-shell";
import { AppRoutes } from "../../routes";
import {
  DIFFICULTY_ADDRESS,
  navItems,
  PATHS,
  profileAddress,
  viewTitle,
} from "../../../shared/patterns/navigation/navigation/navigation";

beforeAll(() => {
  // jsdom has no matchMedia, the bottom bar's drawer reads it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.title = "";
});

const failing = { error: { code: "server.error", text: "Der Server antwortet nicht." } };
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const everyone = { reviewer: true, operator: true };

/** The signed-in app as `App` wires it, around the real routes. Every request fails: orientation must not depend on data. */
function renderAt(path: string, answer: (url: string) => unknown = () => undefined) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const body = answer(new URL(String(url)).pathname);
      return body === undefined ? response(500, failing) : response(200, body);
    }),
  );
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell items={navItems({})} titleOf={viewTitle}>
        <AppRoutes
          api="http://api.test"
          session={{ token: async () => "tok" } as never}
          account={{ id: "1", displayName: "Lena", email: "l@example.test", ...everyone } as never}
          onOpen={() => undefined}
          onOpenProfile={() => undefined}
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
      </AppShell>
    </MemoryRouter>,
  );
}

const VIEWS = Object.entries(PATHS);

describe("US-QS-09 · every view has a unique German title (2.4.2)", () => {
  it("US-QS-09 each address has its own title ending in the product name", () => {
    const titles = [...VIEWS.map(([, path]) => viewTitle(path)), viewTitle(profileAddress("abc"))];
    expect(new Set(titles).size).toBe(titles.length);
    for (const t of titles) expect(t).toMatch(/^.+ – PflanzenDéx$/);
    expect(viewTitle("/")).toBe("PflanzenDéx");
    expect(viewTitle("/gibt-es-nicht")).toBe("PflanzenDéx");
  });

  it.each(VIEWS)("US-QS-09 the view %s sets its title in the document", (_view, path) => {
    renderAt(path);
    expect(document.title).toBe(viewTitle(path));
  });
});

describe("US-QS-09 · every view has one main heading and the regions (1.3.1, 2.4.6)", () => {
  it.each(VIEWS)(
    "US-QS-09 the view %s has exactly one h1, in main or in the top bar below lg (US-QS-32), plus header and navigation",
    async (_view, path) => {
      renderAt(path);
      const main = screen.getByRole("main");
      // The skeleton shows only after its delay (US-QS-14, DS-57, issue 1697), so the page has settled when it has its one
      // h1 and no status: waiting for "no status" alone would pass before the delay has run. A page header below lg sits
      // in the top bar (SG-HEAD-01), so the one h1 is counted over the whole page.
      await waitFor(
        () => {
          expect(within(main).queryByRole("status")).toBeNull();
          expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
        },
        { timeout: 4000 },
      );
      expect(screen.getByRole("banner")).toBeTruthy();
      expect(screen.getAllByRole("navigation").length).toBeGreaterThan(0);
      expect(screen.getAllByRole("main")).toHaveLength(1);
    },
  );
});

describe("US-QS-09 · the navigation is the same in every view (3.2.3, 3.2.4)", () => {
  it("US-QS-09 entries keep their order and names on every view", async () => {
    const seen: string[][] = [];
    for (const [, path] of VIEWS) {
      renderAt(path);
      const bar = screen.getByRole("navigation", { name: "Hauptnavigation" });
      seen.push(
        within(bar)
          .getAllByRole("link")
          // The product name on top of the sidebar is a brand link home, not a destination (US-QS-14).
          .filter((a) => a.textContent !== "PflanzenDéx")
          .map((a) => `${a.textContent}|${a.getAttribute("href")}`),
      );
      cleanup();
    }
    for (const links of seen) expect(links).toEqual(seen[0]);
    // Every destination but the two role pages, which are rows in "Konto" (SG-NAV-01).
    expect(seen[0]?.length).toBe(Object.keys(PATHS).length - 2);
  }, 20_000); // renders every view in one test: ~1 s alone, over the 5 s default under machine load (#200)

  it("US-QS-09 keyboard only: choosing an entry moves the focus to the heading of the new view", async () => {
    renderAt(PATHS.today);
    const bar = screen.getByRole("navigation", { name: "Hauptnavigation" });
    const link = within(bar).getByRole("link", { name: "Sammlung" });
    link.focus();
    await userEvent.keyboard("{Enter}");
    // The focus ends on the page's own heading, never on the route's fallback heading (DS-68, issue 1697): the fallback
    // stays in the document while the page loads, so the test compares the element that holds the focus, not a node found earlier.
    await waitFor(() => {
      const active = document.activeElement;
      expect(active?.tagName).toBe("H1");
      expect(active?.textContent).toBe("Sammlung");
      expect(active?.hasAttribute("data-route-fallback")).toBe(false);
    });
    expect(document.title).toBe("Sammlung – PflanzenDéx");
  });
});

describe("US-QS-09 · a view with nothing to do says so and names the next step (P-09)", () => {
  const empty = (path: string) =>
    ({
      "/hints": { hints: [] },
      "/specimens/hints": { hints: [] },
      "/locations": { locations: [] },
      "/pokedex/ownership": { ownership: { caught: [], unidentified: [] } },
      "/pokedex/seen": { seen: [] },
      "/pokedex/tree": { tree: null },
    })[path];

  it("US-QS-09 · US-QS-18 the empty hints (a page of Heute) say so in text with a button to the next place, under the page heading", async () => {
    renderAt("/hints", empty);
    const page = await screen.findByRole("region", { name: "Fehlt noch" });
    expect(
      await within(page).findByRole("heading", { level: 2, name: "Nichts fehlt" }),
    ).toBeTruthy();
    expect(within(page).getByRole("button", { name: "Zur Sammlung" })).toBeTruthy();
    // The page is the one main heading of the view: the title in its bar.
    expect(screen.getByRole("heading", { level: 1, name: "Fehlt noch" })).toBeTruthy();
  });

  it("US-QS-09 · US-BES-05 the species ordered by difficulty, while empty, name what to do in their text", async () => {
    renderAt(DIFFICULTY_ADDRESS, empty);
    await screen.findByRole("heading", { name: "Noch keine Art gefangen" });
    expect(screen.getByText(/Lege eine Pflanze mit bestimmter Art an/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Pflanze anlegen" })).toBeTruthy();
  });

  it("US-QS-09 a view that failed to load shows its heading, the reason and a retry, not a blank page", async () => {
    renderAt(DIFFICULTY_ADDRESS);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
  });
});
