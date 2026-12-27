// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Species, SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { findCardButton } from "../../specimens/tests/plants-test-helpers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CareProfileSection } from "../../care-profile-page/care-profile-page";
import { CollectionPage } from "../../collection-page/collection-page";
import { HintsPage } from "../../other-pages/hints-page/hints-page";
import { EMPTY_DISTRIBUTION } from "../../insights/distribution-test-helpers";
import { answerCardRead } from "../tests/cards-fake";
import { createPage } from "./create-plant/create-plant.test-helpers";

// DS-48 migration of the module (issue 318): invalid submissions focus the first invalid field and link the German
// message by aria-describedby, every page has a skeleton while loading, every empty view offers a next action.
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const species = { id: "a1", latinName: "Dracaena trifasciata", germanName: "Bogenhanf" } as Species;
const card = (id: string, marker: string | null): SpecimenCard => ({
  id,
  name: marker ? `Bogenhanf – ${marker}` : "Bogenhanf",
  speciesId: "a1",
  marker,
  speciesName: "Bogenhanf",
  status: "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
});

function fakeServer(cards: SpecimenCard[]) {
  const posts: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "POST") {
        posts.push(path);
        return response(200, { id: "e1", name: "x" });
      }
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      return answerCardRead(new URL(String(url)), cards) ?? response(404, {});
    }),
  );
  return posts;
}
const page = () => (
  <MemoryRouter>
    <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
  </MemoryRouter>
);
const describedText = (field: HTMLElement) =>
  (field.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-03 DS-48 invalid submission of the marker", () => {
  it("US-BES-03 the create form focuses the empty marker and links the German message", async () => {
    const posts = fakeServer([card("e1", null)]);
    render(createPage(species));
    const marker = await screen.findByLabelText("Kennzeichen");
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await waitFor(() => expect(document.activeElement).toBe(marker));
    expect(marker.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(marker)).toContain("Gib ein Kennzeichen an");
    expect(posts).toHaveLength(0);
  });

  it("US-BES-03 the create form focuses the first missing marker of an existing specimen", async () => {
    const posts = fakeServer([card("e1", null), card("e2", "Klammer")]);
    render(createPage(species));
    const missing = await screen.findByLabelText("Kennzeichen für „Bogenhanf“");
    await userEvent.type(screen.getByLabelText("Kennzeichen"), "rot");
    await userEvent.click(screen.getByRole("button", { name: "Anlegen" }));
    await waitFor(() => expect(document.activeElement).toBe(missing));
    expect(describedText(missing)).toContain("fehlenden Kennzeichen");
    expect(posts).toHaveLength(0);
  });

  it("US-BES-03 the marker form focuses a refused empty marker and links the German message", async () => {
    const posts = fakeServer([card("e1", null), card("e2", "Klammer")]);
    render(page());
    await userEvent.click(await findCardButton("Kennzeichen ändern: Bogenhanf – Klammer"));
    // The refusal is known once the plants of the species are read (issue 2844).
    await waitFor(() =>
      expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes("species=a1"))).toBe(
        true,
      ),
    );
    const marker = await screen.findByLabelText("Kennzeichen", { selector: "input" });
    await userEvent.clear(marker);
    await userEvent.click(screen.getByRole("button", { name: "Kennzeichen sichern" }));
    await waitFor(() => expect(document.activeElement).toBe(marker));
    expect(marker.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(marker)).toContain("Gib dieser Pflanze ein Kennzeichen.");
    expect(posts).toHaveLength(0);
  });
});

describe("US-QS-32 · SG-TYPE-06 a species without a German name stands in italics in the texts of the forms", () => {
  const latin = "Dracaena trifasciata";

  it("US-QS-32 · SG-TYPE-06 the name line of the create form", async () => {
    fakeServer([]);
    render(createPage({ ...species, germanName: null } as unknown as Species));
    const preview = await screen.findByText(/^Name:/);
    expect(preview.querySelector("i")?.textContent).toBe(latin);
  });

  it("US-QS-32 · SG-TYPE-06 the plant and the line 'Wird zu' of the marker form", async () => {
    const plant = {
      ...card("e1", "Klammer"),
      name: `${latin} – Klammer`,
      speciesName: latin,
      speciesLatinName: latin,
    };
    fakeServer([plant]);
    render(page());
    await userEvent.click(await findCardButton(`Kennzeichen ändern: ${plant.name}`));
    const preview = await screen.findByText(/^Wird zu:/);
    expect(preview.querySelector("i")?.textContent).toBe(latin);
    const dialog = screen.getByRole("dialog");
    expect([...dialog.querySelectorAll("p.font-semibold i")].map((i) => i.textContent)).toEqual([
      latin,
    ]);
  });
});

describe("US-BES-02 DS-52 skeletons mirror the pages while they load", () => {
  const pending = () =>
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
  const token = async () => "tok";
  const views: [string, () => React.ReactElement][] = [
    ["collection", () => page()],
    ["hints", () => <HintsPage api="http://api" token={token} onOpen={vi.fn()} />],
    [
      "care profile section",
      () => <CareProfileSection api="http://api" token={token} speciesId="s1" />,
    ],
  ];
  it.each(views)(
    "US-BES-02 the %s page shows placeholder blocks inside the one status",
    async (_name, view) => {
      pending();
      render(view());
      const status = await screen.findByRole("status");
      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(status.textContent).toContain("geladen");
      expect(status.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(2);
    },
  );
});

describe("US-BES-08 DS-26 an empty view offers the next action", () => {
  it("US-BES-08 without hints the empty state leads to the collection", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) =>
        new URL(String(url)).pathname === "/locations"
          ? response(200, { locations: [] })
          : response(200, { hints: [] }),
      ),
    );
    const open = vi.fn();
    render(<HintsPage api="http://api" token={async () => "tok"} onOpen={open} />);
    expect(await screen.findByText(/Nichts fehlt/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zur Sammlung" }));
    expect(open).toHaveBeenCalledWith("collection");
  });

  it("US-BES-06 without specimens the empty state offers the species choice once", async () => {
    fakeServer([]);
    const choose = vi.fn();
    render(
      <MemoryRouter>
        <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={choose} />
      </MemoryRouter>,
    );
    await screen.findByText(/Noch keine Pflanze/);
    await userEvent.click(screen.getByRole("button", { name: "Art wählen" }));
    expect(choose).toHaveBeenCalledTimes(1);
  });
});
