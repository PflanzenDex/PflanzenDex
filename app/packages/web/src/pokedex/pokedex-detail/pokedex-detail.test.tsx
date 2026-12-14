// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { PokedexPage } from "../pokedex-page/pokedex-page";
import { pokedexReadAnswer } from "../pokedex-page/pokedex-reads-fake";

/** Renders in a router, because layers and pages live in the address (US-QS-22); `url` opens a layer. */
const view = (ui: ReactElement, url = "/") =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

const species = (name: string, extra: Record<string, unknown> = {}) => ({
  species: name,
  speciesId: `id-${name.replace(" ", "-")}`,
  genus: name.split(" ")[0],
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-01-01", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  source: null,
  ...extra,
});
const lyrata = species("Ficus lyrata", {
  germanName: "Geigenfeige",
  familyLatin: "Moraceae",
  familyGerman: "Maulbeergewächse",
  chips: ["'Bambino'"],
  specimenCount: 3,
  caughtDate: { date: "2026-03-05", source: "caught_at" },
  source: "https://de.wikipedia.org/wiki/Geigenfeige",
});
const aloe = species("Aloe vera", { caughtDate: { date: null, source: "unknown" } });
const token = async () => "tok";
/** The plant a lookup of the cards of one species finds (US-QS-32, F-0218); the id is what the row opens. */
const PLANT_ID = "plant-aloe";
/** The fetch of the Pokédex page for these caught species (the reads are in `pokedexReadAnswer`), and the cards of one species. */
const stubPokedex = (caught: readonly { species: string }[], cardsStatus = 200) => {
  const fetchStub = vi.fn<typeof fetch>(async (url) => {
    const address = new URL(String(url));
    if (address.pathname === "/specimens/cards") {
      const page =
        cardsStatus === 200
          ? { cards: [{ id: PLANT_ID, name: "Aloe vera" }], next: null }
          : { error: { code: "internal.error" } };
      return new Response(JSON.stringify(page), { status: cardsStatus });
    }
    return new Response(JSON.stringify(pokedexReadAnswer(address.pathname, caught) ?? {}), {
      status: 200,
    });
  });
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
};
const open = async (onOpenSpecies?: (id: string) => void) => {
  stubPokedex([lyrata, aloe]);
  view(
    <PokedexPage api="http://api" token={token} {...(onOpenSpecies ? { onOpenSpecies } : {})} />,
  );
  await screen.findByRole("heading", { level: 1, name: "Arten" });
};
// The entry's name is its German name where known, so the scientific name is found anywhere in the accessible name.
const card = (name: string) =>
  screen.getByRole("button", { name: (accessible) => accessible.includes(name) });
const detail = () => screen.getByRole("region", { name: /Details/ });
/** The row of one fact in the details: its list item, found by the label (US-QS-32, F-0218). */
const fact = (label: string) => {
  const row = within(detail()).getByText(label).closest("li");
  if (row === null) throw new Error(`The fact "${label}" is no list row.`);
  return row;
};
/** The value of a fact: what the row says besides its label, written as one line. */
const valueOf = (label: string) =>
  plain(fact(label).textContent ?? "")
    .replace(label, "")
    .trim();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-POK-09 view details of a species", () => {
  it("US-POK-09 a tap on the entry opens the details in a layer with name, genus, family, count, chips, date and source", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    expect(await screen.findByRole("dialog", { name: "Geigenfeige" })).toBeTruthy();
    const d = within(detail());
    expect(d.getByText("Ficus lyrata")).toBeTruthy();
    expect(valueOf("Gattung")).toBe("Ficus");
    expect(valueOf("Familie")).toBe("Maulbeergewächse (Moraceae)");
    expect(valueOf("Deine Pflanzen")).toBe("3");
    expect(d.getByText("'Bambino'")).toBeTruthy();
    expect(valueOf("Gefangen am")).toBe("05.03.2026");
    const link = d.getByRole("link", { name: /Quelle/ });
    expect(link.getAttribute("href")).toBe("https://de.wikipedia.org/wiki/Geigenfeige");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.getAttribute("rel")).toContain("noreferrer");
  });

  it("US-POK-09 image and short text are shown as unknown while the taxonomy build does not deliver them (P-08)", async () => {
    await open();
    await userEvent.click(card("Aloe vera"));
    const d = within(detail());
    expect(d.getByText("Noch kein Bild vorhanden.")).toBeTruthy();
    expect(d.getByText(/Quelle: unbekannt/)).toBeTruthy();
    expect(valueOf("Gefangen am")).toBe("unbekannt");
    expect(valueOf("Familie")).toBe("unbekannt");
    expect(d.queryByText(/Kurztext/)).toBeNull();
    expect(d.queryByRole("link", { name: /Quelle/ })).toBeNull();
    expect(screen.queryByText(/US-POK/)).toBeNull();
  });

  it("US-POK-09 a source address with credentials links without them, they never reach the page (P-05)", async () => {
    stubPokedex([species("Aloe vera", { source: "https://nutzer:geheim@example.org/aloe" })]);
    view(<PokedexPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Aloe vera/ }));
    const link = within(detail()).getByRole("link", { name: /Quelle/ });
    expect(link.getAttribute("href")).toBe("https://example.org/aloe");
    expect(detail().innerHTML).not.toContain("geheim");
  });

  it("US-POK-09 a source that is not an http(s) link is shown as plain text, never as a link", async () => {
    stubPokedex([species("Aloe vera", { source: "javascript:alert(1)" })]);
    view(<PokedexPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Aloe vera/ }));
    const d = within(detail());
    expect(d.queryByRole("link", { name: /Quelle/ })).toBeNull();
    expect(d.getByText(/Quelle: javascript:alert\(1\)/)).toBeTruthy();
  });

  it("US-POK-09 · US-QS-22 at most one layer is open; closing returns to the list", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    expect(screen.getAllByRole("region", { name: /Details/ })).toHaveLength(1);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: /Details/ })).toBeNull();
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(1);
  });

  it("US-POK-09 Escape closes the details and the focus returns to the entry", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: /Details/ })).toBeNull();
    expect(document.activeElement).toBe(card("Ficus lyrata"));
  });

  it("US-POK-09 the card opens by keyboard", async () => {
    await open();
    card("Aloe vera").focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Aloe vera" })).toBeTruthy();
  });

  it("US-POK-09 the link to the species profile reports the species ID outward", async () => {
    const onOpenSpecies = vi.fn();
    await open(onOpenSpecies);
    await userEvent.click(card("Ficus lyrata"));
    // The action stays in the layer under the scrolling details (US-QS-15), so it is no longer inside the details.
    await userEvent.click(screen.getByRole("button", { name: "Zum Artprofil" }));
    expect(onOpenSpecies).toHaveBeenCalledWith("id-Ficus-lyrata");
  });

  it("US-POK-09 without a wired profile there is no dead link", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    expect(screen.queryByRole("button", { name: "Zum Artprofil" })).toBeNull();
  });

  it("US-POK-09 the actions for missing species (wishlist, friend has it) are not offered for a caught species", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    expect(within(detail()).queryByRole("button", { name: /Wunschliste/ })).toBeNull();
    expect(within(detail()).queryByText(/Freund/)).toBeNull();
  });
});

describe("US-QS-32 the species sheet names a species the SG-TYPE-08 way (F-0119)", () => {
  it("US-QS-32 with a German name the body shows the scientific name in italics once, under the German title", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    const d = within(detail());
    const latin = d.getByText("Ficus lyrata");
    expect(latin.tagName).toBe("I");
    expect(d.getAllByText("Ficus lyrata")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Geigenfeige" })).toBeTruthy();
  });

  it("US-QS-32 without a German name the sheet title holds the scientific name, and the body does not repeat it", async () => {
    await open();
    await userEvent.click(card("Aloe vera"));
    expect(screen.getByRole("dialog", { name: "Aloe vera" })).toBeTruthy();
    expect(within(detail()).queryByText("Aloe vera")).toBeNull();
  });
});

describe("US-POK-09 · US-QS-22 the layer of a species is in the address", () => {
  it("US-POK-09 · US-QS-22 an address with the layer of a species opens its details", async () => {
    stubPokedex([lyrata, aloe]);
    view(<PokedexPage api="http://api" token={token} />, "/?sheet=species-Aloe vera");
    const region = await screen.findByRole("region", { name: /Details/ });
    expect(within(region).getByText("Gattung")).toBeTruthy();
    expect(within(region).getByText("Aloe")).toBeTruthy();
  });

  it("US-POK-09 · US-QS-32 · SG-ICON-01 every entry shows a visible tap marker (a lucide chevron icon), not only the hover state", async () => {
    await open();
    // The chevron of the object row (GroupedRow, SG-LIST-03): an icon after the placeholder, never text.
    const marker = card("Ficus lyrata").closest("li")?.querySelector("svg.lucide-chevron-right");
    expect(marker?.tagName.toLowerCase()).toBe("svg");
    expect(marker?.getAttribute("class")).toContain("size-[16px]");
    expect(marker?.getAttribute("class")).not.toContain("after:content");
    expect(marker?.textContent).toBe("");
    expect(marker?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("US-QS-32 · F-0218 the species sheet lists its facts as one flat grouped list", () => {
  it("US-QS-32 · F-0218 genus, family, the catch date and the plants are the rows of one list, the caught date once", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    const rows = ["Gattung", "Familie", "Gefangen am", "Deine Pflanzen"].map(fact);
    expect(new Set(rows.map((r) => r.parentElement)).size).toBe(1);
    expect(rows.map((r) => r.parentElement?.tagName)).toEqual(["UL", "UL", "UL", "UL"]);
    expect(within(detail()).getAllByText(/gefangen/i)).toHaveLength(1);
    expect(within(detail()).queryByText(/Status/)).toBeNull();
    expect(within(detail()).queryByText(/Kurztext/)).toBeNull();
  });

  it("US-QS-32 · F-0218 a catch date that is the creation date keeps its approximate sign, an unknown one says unbekannt (P-08)", async () => {
    stubPokedex([
      species("Aloe vera", { caughtDate: { date: "2026-03-05", source: "created_at" } }),
      species("Ficus lyrata"),
    ]);
    view(<PokedexPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Aloe vera/ }));
    expect(valueOf("Gefangen am")).toBe("≈ 05.03.2026");
  });

  it('US-QS-32 · F-0218 with several plants the row "Deine Pflanzen" shows the count and opens the plants, without a lookup', async () => {
    await open();
    const fetchStub = vi.mocked(fetch);
    await userEvent.click(card("Ficus lyrata"));
    const link = within(fact("Deine Pflanzen")).getByRole("link");
    expect(link.getAttribute("href")).toBe("/collection?view=plants");
    expect(valueOf("Deine Pflanzen")).toBe("3");
    expect(link.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    expect(fetchStub.mock.calls.some(([url]) => String(url).includes("/specimens/cards"))).toBe(
      false,
    );
  });

  it('US-QS-32 · F-0218 with one plant the row "Deine Pflanzen" opens that plant', async () => {
    await open();
    const fetchStub = vi.mocked(fetch);
    await userEvent.click(card("Aloe vera"));
    expect(valueOf("Deine Pflanzen")).toBe("1");
    await waitFor(() =>
      expect(within(fact("Deine Pflanzen")).getByRole("link").getAttribute("href")).toBe(
        `/collection/plant/${PLANT_ID}`,
      ),
    );
    const asked = fetchStub.mock.calls.map(([url]) => new URL(String(url)));
    const lookup = asked.find((u) => u.pathname === "/specimens/cards");
    expect(lookup?.searchParams.get("species")).toBe("id-Aloe-vera");
  });

  it("US-QS-32 · F-0218 when the plant cannot be read the row still opens the plants, it is never a dead row (P-10)", async () => {
    stubPokedex([aloe], 500);
    view(<PokedexPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Aloe vera/ }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(3));
    expect(within(fact("Deine Pflanzen")).getByRole("link").getAttribute("href")).toBe(
      "/collection?view=plants",
    );
  });
});
