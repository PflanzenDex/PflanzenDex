// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpeciesPage } from "@/catalog";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { speciesParts } from "./species-parts";

/** The code of the keeper block waits until a test releases it, as a chunk on a slow connection does. */
const chunk = vi.hoisted(() => {
  let release: () => void = () => undefined;
  const arrived = new Promise<void>((resolve) => (release = resolve));
  return { arrived, release: () => release() };
});
vi.mock("@/pokedex", async (importOriginal) => {
  const { lazyPage } = await import("@/shared/platform/routing/lazy-page/lazy-page");
  return {
    ...(await importOriginal<typeof import("@/pokedex")>()),
    SpeciesKeeper: lazyPage(async () => {
      await chunk.arrived;
      const m = await import("@/pokedex/pokedex-detail/pokedex-detail");
      return { default: m.SpeciesKeeper };
    }),
  };
});

const species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  epithet: "trifasciata",
  germanName: "Bogenhanf",
  synonyms: [],
  difficulty: 1,
  reviewStatus: "reviewed",
  own: false,
  version: 1,
};
const caught = {
  speciesId: "a1",
  species: "Dracaena trifasciata",
  genus: "Dracaena",
  source: null,
  chips: [],
  specimenCount: 2,
  caughtDate: { date: "2026-03-04", source: "specimen" },
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The server: the species at once, the ownership when `ownership` says so. Counts the ownership reads. */
function server(ownership: () => Promise<Response>) {
  const reads = { ownership: 0 };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/pokedex/ownership") {
        reads.ownership += 1;
        return ownership();
      }
      return json(200, species);
    }),
  );
  return reads;
}
const owned = (list: unknown[]) => async () =>
  json(200, { ownership: { caught: list, unidentified: [] } });

const api = "http://api";
const token = async () => "tok";
const { keeper, useKeeperSettled } = speciesParts(api, token);
const page = () => (
  <MemoryRouter initialEntries={["/collection/species/a1"]}>
    <SpeciesPage
      api={api}
      token={token}
      openId="a1"
      tab="collection"
      onChoose={vi.fn()}
      parts={{ ...(keeper && { keeper }), ...(useKeeperSettled && { useKeeperSettled }) }}
    />
  </MemoryRouter>
);
const heading = () => screen.queryByRole("heading", { level: 1 });
/** Lets the answered reads arrive in the view. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

setViewportWidth(360);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-14 the keeper block takes its place with the species page (DS-54)", () => {
  it("US-QS-14 the page waits for the code of the block, then shows both at once", async () => {
    server(owned([caught]));
    render(page());
    await settle();
    expect(heading()).toBeNull();
    chunk.release();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText("Gefangen am")).toBeTruthy();
  });

  it("US-QS-14 the page waits for the ownership read, which starts with the species read", async () => {
    let answer: (r: Response) => void = () => undefined;
    const reads = server(() => new Promise((resolve) => (answer = resolve)));
    render(page());
    await waitFor(() => expect(reads.ownership).toBe(1));
    await settle();
    expect(heading()).toBeNull();
    answer(json(200, { ownership: { caught: [caught], unidentified: [] } }));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText("Gefangen am")).toBeTruthy();
    expect(reads.ownership).toBe(1);
  });

  it("US-QS-14 a failed ownership read holds no page: the block says so at once, with one read", async () => {
    const reads = server(async () => json(500, { error: { code: "internal.error" } }));
    render(page());
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("alert")).toBeTruthy();
    await settle();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(reads.ownership).toBe(1);
  });

  it("US-QS-14 a species that is not caught leaves no block and no gap", async () => {
    server(owned([]));
    const { container } = render(page());
    await screen.findByRole("heading", { level: 1 });
    await settle();
    expect(screen.queryByText("Gefangen am")).toBeNull();
    expect(container.querySelector("[role=status], [role=alert]")).toBeNull();
  });

  it("US-QS-14 with the reads already at hand the page shows at once", () => {
    server(owned([caught]));
    const client = new QueryClient();
    client.setQueryData(["catalog", "species", "a1"], species);
    client.setQueryData(["pokedex", "ownership"], { caught: [caught], unidentified: [] });
    render(<QueryClientProvider client={client}>{page()}</QueryClientProvider>);
    expect(heading()).not.toBeNull();
    expect(screen.getByText("Gefangen am")).toBeTruthy();
  });
});

describe("FR-POK-07 · US-QS-06 the Wikipedia story on the species page", () => {
  const article = "https://de.wikipedia.org/wiki/Bogenhanf";
  const story = {
    ...species,
    botanicalStory: "Eine alte Zimmerpflanze.",
    source: article,
    fieldSources: [{ field: "botanical_story", source: "wikipedia", link: article }],
  };

  it("FR-POK-07 names source and license like the collector card and links the article, once", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => json(200, story)),
    );
    const { sourceLink, wikipediaCredit } = speciesParts(api, token);
    render(
      <MemoryRouter initialEntries={["/collection/species/a1"]}>
        <SpeciesPage
          api={api}
          token={token}
          openId="a1"
          tab="collection"
          onChoose={vi.fn()}
          parts={{
            ...(sourceLink && { sourceLink }),
            ...(wikipediaCredit && { wikipediaCredit }),
          }}
        />
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole("tab", { name: "Herkunft" }));
    const link = await screen.findByRole("link", { name: "Quelle: Wikipedia (CC BY-SA)" });
    expect(link.getAttribute("href")).toBe(article);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.className).toContain("min-h-11");
    expect(screen.getByRole("tabpanel").textContent?.split("Wikipedia")).toHaveLength(2);
  });
});
