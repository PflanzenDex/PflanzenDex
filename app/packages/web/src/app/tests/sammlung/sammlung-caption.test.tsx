// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CollectionArea } from "../../destinations/collection-area/collection-area";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import { pokedexReadAnswer } from "../../../pokedex/pokedex-page/pokedex-reads-fake";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";

// The real modes of the Sammlung with a server that has nothing to show: the count line is reserved while a mode loads
// and given back when the mode has an outcome without a count (US-QS-32, SG-STATE-02, issue 1910).

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const emptyWishlist = {
  candidates: [],
  zones: [],
  duplicates: [],
  unfit: [],
  hint: { text: "Keine offenen Kandidaten.", nextAction: "Erfasse einen Wunsch." },
  replenishment: {
    buffer: 2,
    zones: [],
    discoverZone: null,
    actions: { discover: false, suggestions: false },
    nextAction: null,
  },
};

/** A server with an account that holds nothing: empty plants, no species, no wishes, no devices. */
function stubEmptyServer() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/pokedex/ownership")
        return response(200, { ownership: { caught: [], unidentified: [] } });
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (path.startsWith("/specimens/cards"))
        return answerCardRead(new URL(String(url)), []) ?? response(404, {});
      if (path === "/specimens/difficulty") return response(200, { rows: [] });
      const pokedex = pokedexReadAnswer(path, []);
      if (pokedex !== undefined) return response(200, pokedex);
      if (path === "/wishes/candidates") return response(200, emptyWishlist);
      if (path === "/wishes/bought")
        return response(200, { bought: [], hint: { text: "Nichts gekauft.", nextAction: "x" } });
      if (path === "/wishes/discarded")
        return response(200, {
          discarded: [],
          hint: { text: "Nichts verworfen.", nextAction: "x" },
        });
      return response(200, {});
    }),
  );
}

/** A server that fails every request. */
function stubFailingServer() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => response(500, {})),
  );
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

const reserve = () => document.querySelector("[data-caption-reserve]");

beforeAll(async () => {
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../pokedex/pokedex-page/pokedex-page"),
    import("../../../wishlist/wishlist-page/wishlist-page"),
    import("../../../collection/other-pages/difficulty-page/difficulty-page"),
    import("../../../care/phases/care-phases-page/care-phases-page"),
    import("../../../equipment/equipment-page/equipment-page"),
  ]);
}, 30_000);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("US-QS-32 · SG-STATE-02 the empty count line of the title area lasts only while the mode loads (issue 1910)", () => {
  it("US-QS-32 the wishlist without open wishes shows no count and leaves no empty line under the title once it has loaded", async () => {
    stubEmptyServer();
    renderAt("/collection?view=wishlist");
    // While it loads, the line is reserved, so a count that arrives would not push the list.
    expect(reserve()).not.toBeNull();
    await waitFor(() => expect(reserve()).toBeNull());
    expect(screen.queryByText(/offene Wünsche?$/)).toBeNull();
  });

  it.each([
    ["the plants", "/collection?view=plants"],
    ["the plants by care phase", "/collection?view=plants&group=phase"],
    ["the species", "/collection?view=species"],
    ["the species by difficulty", "/collection?view=species&sort=difficulty"],
    ["the wishlist", "/collection?view=wishlist"],
    ["the devices", "/collection?view=equipment"],
  ])(
    "US-QS-32 · P-10 %s: a failed load shows its error with the retry and leaves no empty line under the title",
    async (_name, path) => {
      stubFailingServer();
      renderAt(path);
      expect(reserve()).not.toBeNull();
      expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
      await waitFor(() => expect(reserve()).toBeNull());
    },
  );

  it("US-QS-32 the count of a mode that has one takes the place of the empty line, also after a mode that has none", async () => {
    stubEmptyServer();
    renderAt("/collection?view=wishlist");
    await waitFor(() => expect(reserve()).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Pflanzen" }));
    expect(await screen.findByText("0 Pflanzen")).toBeTruthy();
    expect(reserve()).toBeNull();
  });
});
