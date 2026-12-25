// @vitest-environment jsdom
import type { CollectorCard as Card } from "@pflanzendex/core";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CollectorCard } from "./collector-card";
import { CollectorDetails } from "./collector-details/collector-details";

beforeAll(() => {
  setViewportWidth(360);
});

afterEach(cleanup);

/** The line of the catch badge: split in parts that stay whole (US-QS-15), it reads as one text. */
const badgeLine = (text: string) =>
  screen.getByText(
    (_, el) => !!el?.querySelector(":scope > [data-meta-part]") && plain(el.textContent) === text,
  );

const card = (extra: Partial<Card> = {}): Card => ({
  number: 7,
  species: "Ficus benjamina",
  state: "missing",
  order: null,
  germanName: "Birkenfeige",
  germanNameFull: "Birkenfeige (Zimmerlinde)",
  summary: "Ein Baum.",
  summaryLanguage: "de",
  genus: "Ficus",
  genusSpeciesCount: 800,
  speciesPoor: false,
  difficulty: 2,
  lightZone: 3,
  imageUrl: "https://upload.example/ficus.jpg",
  sourceUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
  family: "Moraceae",
  caughtDate: null,
  specimenCount: 0,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
  appRarity: null,
  ...extra,
});
/** A caught card: only a caught card shows its photo on the front (US-POK-01). */
const CAUGHT = {
  state: "caught",
  caughtDate: { date: "2026-03-12", source: "caught_at" },
} as const;
/** The card in a router: "Mehr" pushes a page, so the card needs the address (US-QS-32). */
const ui = (c: Card) => (
  <MemoryRouter>
    <CollectorCard card={c} />
  </MemoryRouter>
);
const show = (c: Card) => render(ui(c));

/**
 * The card and, beside it, the details that "Mehr" shows on its page (US-QS-32): the page is tested in its own file, here
 * the details are tested as they are, in a region the test can name. The name of the card is the German name, else the
 * scientific one.
 */
function showMore(c: Card = card()) {
  const view = render(
    <MemoryRouter>
      <CollectorCard card={c} />
      <section aria-label="Details">
        <CollectorDetails card={c} />
      </section>
    </MemoryRouter>,
  );
  return { ...view, sheet: within(screen.getByRole("region", { name: "Details" })) };
}

/** The rows of the facts group of the details, each as a keeper reads it: the label, a space, the value (US-QS-32). */
const factRows = (sheet: ReturnType<typeof within>) =>
  within(sheet.getByRole("region", { name: "Merkmale" }))
    .getAllByRole("listitem")
    .map((row) => plain(row.textContent));
/** A line no card shows: the keeper cannot add the facts from it (US-QS-24, owner decision 2026-12-23). */
const NEXT_STEP = /Ergänzen, sobald/;

/** The address of the router, so a test sees where "Mehr" leads. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

describe("US-POK-01 collector card", () => {
  it("US-POK-01 the front shows the number with the catch, the names, the light zone and the difficulty", () => {
    show(card());
    expect(badgeLine("#007 · noch nicht gefangen")).toBeTruthy();
    expect(screen.getByText("Ficus benjamina")).toBeTruthy();
    expect(screen.getByText("Birkenfeige").getAttribute("title")).toBe("Birkenfeige (Zimmerlinde)");
    expect(screen.getByText("Lichtzone 3")).toBeTruthy();
    expect(document.querySelectorAll("li svg.lucide-star")).toHaveLength(3);
    expect(document.querySelectorAll('li svg.lucide-star[fill="currentColor"]')).toHaveLength(2);
    expect(screen.getByText("Mittel")).toBeTruthy();
  });

  it("US-QS-14 · US-QS-32 the difficulty is plain text for screen readers, not an aria-label on a span", () => {
    show(card());
    expect(screen.getByText("Schwierigkeit 2 von 3").className).toContain("sr-only");
    expect(document.querySelector("span[aria-label]")).toBeNull();
  });

  it("US-POK-01 the front shows at most two facts, and no text, genus count, rarity line or source", () => {
    show(
      card({ natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: true } }),
    );
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText("Ein Baum.")).toBeNull();
    expect(screen.queryByText(/Gattung/)).toBeNull();
    expect(screen.queryByText(/in der Natur|In PflanzenDéx/)).toBeNull();
    expect(screen.queryByRole("group", { name: "Quellen" })).toBeNull();
  });

  it("US-POK-01 the front has no action but 'Mehr': the card is the one button of its front", () => {
    show(card());
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Mehr"]);
  });

  it("US-POK-01 the details shows the short text, the genus count and the scientific name above the sections", () => {
    const { sheet } = showMore();
    expect(sheet.getByText("Ein Baum.")).toBeTruthy();
    expect(factRows(sheet)).toContain("Gattung 800 Arten");
    expect(sheet.getByText("Ficus benjamina").className).toContain("italic");
  });

  it("US-QS-32 · SG-LIST-04 the facts are one group of label and value rows, each fact once", () => {
    const { sheet } = showMore(
      card({
        specimenCount: 2,
        natureRarity: GBIF,
        appRarity: { owners: 8, participants: 20, percent: 40 },
      }),
    );
    expect(factRows(sheet)).toEqual([
      "Gattung 800 Arten",
      "Schwierigkeit 2 von 3 Mittel",
      "Lichtzone 3",
      "Gefährdung in der Natur gefährdet (VU)",
      "Fundmeldungen in der Natur 1.231",
      "In PflanzenDéx 40 % (8 von 20 Sammlern mit freigegebener Statistik)",
      "Pflanzen 2",
    ]);
    const facts = sheet.getByRole("region", { name: "Merkmale" });
    expect(within(facts).getAllByRole("list")).toHaveLength(1);
    expect(sheet.queryByText(NEXT_STEP)).toBeNull();
  });

  it("US-QS-32 · SG-FMT-02 · SG-FMT-03 the genus count agrees in number and groups its thousands", () => {
    expect(factRows(showMore(card({ genusSpeciesCount: 1 })).sheet)).toContain("Gattung 1 Art");
    cleanup();
    expect(factRows(showMore(card({ genusSpeciesCount: 2150 })).sheet)).toContain(
      "Gattung 2.150 Arten",
    );
  });

  it("US-POK-01 · P-08 unknown values read 'unbekannt' instead of a number, on the front and in the details", () => {
    const { sheet } = showMore(
      card({ genusSpeciesCount: null, difficulty: null, lightZone: null, germanName: null }),
    );
    expect(screen.getByText("Lichtzone unbekannt")).toBeTruthy();
    expect(screen.getByText("Schwierigkeit unbekannt")).toBeTruthy();
    expect(factRows(sheet)).toEqual(
      expect.arrayContaining([
        "Gattung unbekannt",
        "Schwierigkeit unbekannt",
        "Lichtzone unbekannt",
      ]),
    );
    // No fold hides a row any more: each unknown value stands in its row, and no line asks the keeper to add it (US-QS-24).
    expect(sheet.queryByText(/Angaben? fehlen?/)).toBeNull();
    expect(sheet.queryByText(NEXT_STEP)).toBeNull();
  });

  it("US-POK-01 a missing card keeps name and facts visible and says it is not caught yet", () => {
    show(card());
    expect(screen.getByText(/noch nicht gefangen/)).toBeTruthy();
    expect(screen.queryByText("Pflanzen")).toBeNull();
  });

  it("US-POK-01 a caught card shows the number with the date as TT.MM.JJJJ (SG-FMT-01), the number of specimens only above 1 and in the details", () => {
    const caught = {
      state: "caught",
      caughtDate: { date: "2026-03-12", source: "caught_at" },
    } as const;
    const one = showMore(card({ ...caught, specimenCount: 1 }));
    expect(badgeLine("#007 · gefangen 12.03.2026")).toBeTruthy();
    expect(factRows(one.sheet).some((row) => row.startsWith("Pflanzen"))).toBe(false);
    cleanup();
    const three = showMore(card({ ...caught, specimenCount: 3 }));
    expect(factRows(three.sheet)).toContain("Pflanzen 3");
  });

  it("US-QS-32 · SG-COLOR-01 the badge of a caught card is as neutral as that of an uncaught one: the words carry the state", () => {
    const badge = (text: string) => badgeLine(text).parentElement as HTMLElement;
    show(card());
    const uncaught = badge("#007 · noch nicht gefangen").className;
    cleanup();
    show(card(CAUGHT));
    expect(badge("#007 · gefangen 12.03.2026").className).toBe(uncaught);
    expect(uncaught).toContain("border-border");
  });

  it("US-POK-01 · SG-COLOR-01 the badge of a species-poor genus is a neutral state badge in the details", () => {
    const { sheet } = showMore(card({ speciesPoor: true }));
    expect(sheet.getByText("Artenarm").className).toContain("border-border");
  });

  it("US-POK-07 a creation date reads 'gefangen ≈ …', and a caught card without a date still says it is caught (P-08)", () => {
    const { rerender } = show(
      card({ state: "caught", caughtDate: { date: "2026-03-05", source: "created_at" } }),
    );
    expect(badgeLine("#007 · gefangen ≈ 05.03.2026")).toBeTruthy();
    rerender(ui(card({ state: "caught", caughtDate: { date: null, source: "unknown" } })));
    expect(badgeLine("#007 · gefangen, Datum unbekannt")).toBeTruthy();
  });

  it("US-POK-01 without text the details says that no description is available", () => {
    const { sheet } = showMore(card({ summary: null }));
    expect(sheet.getByText("Keine Beschreibung vorhanden.")).toBeTruthy();
  });

  it("US-POK-01 a caught card links the image from its source, with the license in the credit under it", () => {
    show(card(CAUGHT));
    expect(screen.getByRole("img").getAttribute("src")).toBe("https://upload.example/ficus.jpg");
    const link = screen.getByRole("link", { name: /^Bild: Wikipedia/ });
    expect(link.getAttribute("href")).toBe("https://de.wikipedia.org/wiki/Ficus_benjamina");
    expect(link.textContent).toContain("CC BY-SA");
  });

  it("US-POK-01 an uncaught card shows the family silhouette instead of the photo, with no image, credit or link on its front", () => {
    const { container } = show(card({ family: "Cactaceae" }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(figureOf(container).querySelector("figcaption")).toBeNull();
    const silhouette = boxOf(container).querySelector("[data-motif]") as HTMLElement;
    expect(silhouette.getAttribute("data-motif")).toBe("cactus");
    expect(silhouette.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText(/noch nicht gefangen/)).toBeTruthy();
  });

  it("US-POK-01 a caught card without a picture, or with one that fails to load, shows the family silhouette", () => {
    const { container } = show(card({ ...CAUGHT, family: "Araceae", imageUrl: null }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(boxOf(container).querySelector("[data-motif]")?.getAttribute("data-motif")).toBe("arum");
    cleanup();
    const failed = show(card({ ...CAUGHT, family: "Arecaceae" }));
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();
    expect(boxOf(failed.container).querySelector("[data-motif]")?.getAttribute("data-motif")).toBe(
      "palm",
    );
  });

  it("US-POK-01 an unlisted family and an unknown family show the sprout", () => {
    for (const family of ["Moraceae", null]) {
      const { container } = show(card({ family }));
      expect(boxOf(container).querySelector("[data-motif]")?.getAttribute("data-motif")).toBe(
        "sprout",
      );
      cleanup();
    }
  });

  it("US-POK-01 a species-poor genus gets the badge in the details, a caught one also the rarity frame on the card", () => {
    const { container, sheet, rerender } = showMore(
      card({ speciesPoor: true, genusSpeciesCount: 4 }),
    );
    expect(sheet.getByText("Artenarm")).toBeTruthy();
    expect(container.querySelector("[data-rarity]")).toBeNull();
    rerender(ui(card({ speciesPoor: true, genusSpeciesCount: 4, state: "caught" })));
    expect(container.querySelector("[data-rarity]")).not.toBeNull();
  });

  it("US-QS-32 · SG-COLOR-04 the rarity frame is neutral: rare is not a deviation (issue 2174)", () => {
    const { container } = show(card({ speciesPoor: true, state: "caught" }));
    const frame = container.querySelector("[data-rarity]") as HTMLElement;
    expect(frame.className).toContain("border-2");
    expect(frame.className).not.toMatch(/warning|destructive/);
  });
});

describe("US-QS-15 · US-QS-32 the collector card opens its details behind Mehr", () => {
  /** The card in a router that shows its address and a way back, the way the layer "Sammlerkarten" stands in the history. */
  function at(url: string, c: Card = card()) {
    function Back() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => void navigate(-1)}>
          Zurückgehen
        </button>
      );
    }
    return render(
      <MemoryRouter initialEntries={["/collection", url]} initialIndex={1}>
        <CollectorCard card={c} />
        <Where />
        <Back />
      </MemoryRouter>,
    );
  }

  it("US-QS-15 · US-QS-32 'Mehr' is named 'Mehr: {name}' and is a button of 44 px", () => {
    show(card());
    const button = screen.getByRole("button", { name: "Mehr: Birkenfeige" });
    expect(button.textContent).toBe("Mehr");
    expect(button.className).toContain("min-h-[44px]");
    expect(button.hasAttribute("aria-haspopup")).toBe(false);
  });

  it("US-QS-32 'Mehr' pushes the page of the card in the stack of the Sammlung and opens no dialog", async () => {
    at("/collection?view=species");
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Birkenfeige" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection/card/Ficus%20benjamina");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 from the layer Sammlerkarten the page is pushed above the layer, so Back reopens the layer", async () => {
    at("/collection?view=species&sheet=cards");
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Birkenfeige" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection/card/Ficus%20benjamina");
    await userEvent.click(screen.getByRole("button", { name: "Zurückgehen" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection?view=species&sheet=cards");
  });

  it("US-QS-32 · WCAG 2.4.3 the button takes the focus on a tap, so Back can find it again (Safari)", async () => {
    at("/collection?view=species");
    const button = screen.getByRole("button", { name: "Mehr: Birkenfeige" });
    await userEvent.click(button);
    expect(document.activeElement).toBe(button);
  });

  it("US-QS-32 the page of a card without a German name is named with the scientific name", async () => {
    at("/collection?view=species", card({ germanName: null, germanNameFull: null }));
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Ficus benjamina" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection/card/Ficus%20benjamina");
  });

  it("US-QS-15 · US-QS-32 the details have three sections, Beschreibung, Merkmale and Quellen, as level-3 headings (a sheet or a pane title is above them)", () => {
    const { sheet } = showMore();
    expect(sheet.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Beschreibung",
      "Merkmale",
      "Quellen",
    ]);
  });

  it("US-QS-15 · US-QS-32 the card has no scroll region of its own: the deck never scrolls", () => {
    const { container } = show(card());
    expect(
      container.querySelectorAll(
        '[class*="overflow-y-auto"], [class*="overflow-auto"], [data-scroll-region]',
      ),
    ).toHaveLength(0);
  });

  it("US-QS-32 the front shows no details of the page: no text, no sections", () => {
    show(card());
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText("Ein Baum.")).toBeNull();
  });

  it("US-QS-15 the card names its species for the way back (data-species)", () => {
    show(card());
    expect(screen.getByRole("article").getAttribute("data-species")).toBe("Ficus benjamina");
  });
});

describe("US-QS-06 sources and licenses on the collector card (FR-POK-07)", () => {
  it("US-QS-06 Wikipedia text without a known source link still names source and license in the details, without a link", () => {
    const { sheet } = showMore(card({ imageUrl: null, sourceUrl: null }));
    expect(sheet.getByText("Wikipedia (CC BY-SA)")).toBeTruthy();
    expect(sheet.getByText("Link unbekannt")).toBeTruthy();
    expect(sheet.queryByRole("link")).toBeNull();
  });

  it("US-QS-06 a Wikipedia image without a known source link also names source and license", () => {
    show(card({ ...CAUGHT, summary: null, sourceUrl: null }));
    expect(screen.getByText("Bild: Wikipedia (CC BY-SA), Link unbekannt")).toBeTruthy();
  });

  it("US-QS-06 nothing from Wikipedia on the card: no attribution", () => {
    const { sheet } = showMore(card({ summary: null, imageUrl: null, sourceUrl: null }));
    expect(screen.queryByText(/Wikipedia/)).toBeNull();
    expect(sheet.queryByText(/Wikipedia/)).toBeNull();
  });
});

describe("US-POK-13 rarity in nature on the card", () => {
  const src = {
    url: "https://api.gbif.org/v1/species/42/iucnRedListCategory",
    retrievedAt: "2026-10-16T10:00:00.000Z",
  };

  it("US-POK-13 says unknown when no source gave a value (P-08)", () => {
    const { sheet } = showMore();
    expect(factRows(sheet)).toEqual(
      expect.arrayContaining([
        "Gefährdung in der Natur unbekannt",
        "Fundmeldungen in der Natur unbekannt",
      ]),
    );
    expect(sheet.queryByText(NEXT_STEP)).toBeNull();
    expect(sheet.queryByText(/Hinweis/)).toBeNull();
  });

  it("US-POK-13 labels category and occurrence count 'in der Natur'; their source and retrieval date are in the sources section", () => {
    const { sheet } = showMore(
      card({
        natureRarity: {
          iucn: { category: "VU", ...src },
          occurrences: {
            count: 1231,
            ...src,
            url: "https://api.gbif.org/v1/occurrence/count?taxonKey=42",
          },
          gbifKey: 42,
          threatened: true,
        },
      }),
    );
    expect(factRows(sheet)).toEqual(
      expect.arrayContaining([
        "Gefährdung in der Natur gefährdet (VU)",
        "Fundmeldungen in der Natur 1.231",
      ]),
    );
    const row = sheet.getByRole("group", { name: "Quellen" });
    expect(within(row).getAllByRole("link", { name: "GBIF" })).toHaveLength(1);
    expect(row.textContent).toContain("abgerufen 16.10.2026");
  });

  it("US-POK-13 shows a neutral note for a threatened species and none for a safe one", () => {
    const safe = showMore(
      card({
        natureRarity: {
          iucn: { category: "LC", ...src },
          occurrences: null,
          gbifKey: null,
          threatened: false,
        },
      }),
    );
    expect(factRows(safe.sheet)).toContain("Gefährdung in der Natur nicht gefährdet (LC)");
    expect(safe.sheet.queryByText(/Hinweis/)).toBeNull();
    cleanup();
    const threatened = showMore(
      card({
        natureRarity: {
          iucn: { category: "EN", ...src },
          occurrences: null,
          gbifKey: null,
          threatened: true,
        },
      }),
    );
    expect(
      threatened.sheet.getByText("Hinweis: Diese Art gilt in der Natur als bedroht."),
    ).toBeTruthy();
  });

  it("US-POK-13 without a GBIF species key the sources section names GBIF with its date as plain text, and no link (P-08, P-10)", () => {
    const { sheet } = showMore(
      card({
        natureRarity: {
          iucn: {
            category: "LC",
            ...src,
            url: "https://api.gbif.org/v1/species/42/iucnRedListCategory",
          },
          occurrences: null,
          gbifKey: null,
          threatened: false,
        },
      }),
    );
    const row = sheet.getByRole("group", { name: "Quellen" });
    // The address of the interface answer is not a page for a keeper: no key, no link, and the row still names its source.
    expect(within(row).queryByRole("link", { name: "GBIF" })).toBeNull();
    expect(row.textContent).toContain("GBIF");
    expect(row.textContent).toContain("abgerufen 16.10.2026");
    expect(row.querySelector('a[href*="gbif.org"]')).toBeNull();
  });

  it("US-POK-13 a GBIF species key that is not a positive whole number gives no link", () => {
    for (const gbifKey of [0, -3, 1.5, Number.NaN]) {
      cleanup();
      const { sheet } = showMore(
        card({
          natureRarity: {
            iucn: { category: "LC", ...src },
            occurrences: null,
            gbifKey,
            threatened: false,
          },
        }),
      );
      expect(sheet.queryByRole("link", { name: "GBIF" })).toBeNull();
      expect(sheet.getByRole("group", { name: "Quellen" }).textContent).toContain("GBIF");
    }
  });
});

describe("US-POK-14 rarity in PflanzenDex on the card", () => {
  it("US-POK-14 · P-05 has no row, not even 'unbekannt', when the server sends none (too few accounts)", () => {
    const { sheet } = showMore();
    expect(factRows(sheet).filter((row) => row.startsWith("In PflanzenDéx"))).toEqual([]);
  });

  it("US-POK-14 shows the share with its basis and says whom it counts, labelled 'in PflanzenDex'", () => {
    const { sheet } = showMore(
      card({ appRarity: { owners: 482, participants: 1204, percent: 40 } }),
    );
    expect(factRows(sheet)).toContain(
      "In PflanzenDéx 40 % (482 von 1.204 Sammlern mit freigegebener Statistik)",
    );
  });

  it("US-POK-14 rounds honestly at the edges", () => {
    const texts = [
      [{ owners: 1, participants: 300, percent: 0 }, "weniger als 1 % (1 von 300"],
      [{ owners: 299, participants: 300, percent: 100 }, "mehr als 99 % (299 von 300"],
      [{ owners: 0, participants: 20, percent: 0 }, "0 % (0 von 20"],
      [{ owners: 1200, participants: 3000, percent: 40 }, "40 % (1.200 von 3.000"],
    ] as const;
    for (const [appRarity, share] of texts) {
      const { sheet } = showMore(card({ appRarity }));
      expect(factRows(sheet)).toContain(
        `In PflanzenDéx ${share} Sammlern mit freigegebener Statistik)`,
      );
      cleanup();
    }
  });
});

describe("US-QS-32 the collector card names a species the SG-TYPE-08 way", () => {
  it("US-QS-32 the German name leads, upright; the scientific name is italic on the line below", () => {
    show(card());
    const german = screen.getByText("Birkenfeige");
    expect(german.tagName).toBe("SPAN");
    expect(german.closest("i")).toBeNull();
    const latin = screen.getByText("Ficus benjamina");
    expect(latin.tagName).toBe("I");
    // The title comes first in the card, the scientific name after it.
    const order = german.compareDocumentPosition(latin);
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-32 the full German name stays the tooltip of the German title (US-POK-01)", () => {
    show(card());
    expect(screen.getByText("Birkenfeige").getAttribute("title")).toBe("Birkenfeige (Zimmerlinde)");
  });

  it("US-QS-32 without a German name the scientific name is the one italic title, not doubled", () => {
    const { container } = show(card({ germanName: null, germanNameFull: null }));
    expect(screen.getAllByText("Ficus benjamina")).toHaveLength(1);
    expect(screen.getByText("Ficus benjamina").tagName).toBe("I");
    expect(container.querySelector("[title]")?.textContent).not.toBe("Ficus benjamina");
  });
});

/** The GBIF values of a species as the API answers them: two rows, each with its own API address, and the species key. */
const GBIF_URL = "https://api.gbif.org/v1/species/42/iucnRedListCategory";
const GBIF_PAGE = "https://www.gbif.org/species/42";
const GBIF: Card["natureRarity"] = {
  iucn: { category: "VU", url: GBIF_URL, retrievedAt: "2026-10-16T10:00:00.000Z" },
  occurrences: {
    count: 1231,
    url: "https://api.gbif.org/v1/occurrence/count?taxonKey=42",
    retrievedAt: "2026-10-16T10:00:00.000Z",
  },
  gbifKey: 42,
  threatened: true,
};

/** The figure of the shared card picture and its 4:3 box, the first child of the figure. */
const figureOf = (container: HTMLElement) =>
  container.querySelector("figure[data-card-picture]") as HTMLElement;
const boxOf = (container: HTMLElement) => figureOf(container).firstElementChild as HTMLElement;

describe("US-QS-32 · SG-PHOTO-01 the collector card shows its picture in a 4:3 box (F-0133)", () => {
  it("US-QS-32 · SG-PHOTO-01 a card with a picture shows it in the shared 4:3 box, not as a 128 px strip", () => {
    const { container } = show(card(CAUGHT));
    const img = screen.getByRole("img", { name: "Bild von Ficus benjamina" });
    expect(img.getAttribute("src")).toBe("https://upload.example/ficus.jpg");
    expect(boxOf(container).className).toContain("aspect-[4/3]");
    expect(boxOf(container).contains(img)).toBe(true);
    expect(container.innerHTML).not.toContain("h-32");
  });

  it("US-QS-32 · SG-PHOTO-02 a card without a picture keeps the same 4:3 box with the drawn silhouette, no emoji", () => {
    const { container } = show(card({ imageUrl: null, sourceUrl: null }));
    expect(container.querySelector("img")).toBeNull();
    expect(boxOf(container).className).toContain("aspect-[4/3]");
    expect(boxOf(container).querySelector("svg")).not.toBeNull();
    expect(container.textContent).not.toContain("🌱");
  });

  it("US-QS-32 · SG-PHOTO-01 the card has one column that can shrink below its widest content, so the picture stays inside the card at large text", () => {
    show(card());
    expect(screen.getByRole("article").className).toContain("grid-cols-1");
  });

  it("US-QS-32 · SG-PHOTO-01 the picture box leads the card, before the number and the name", () => {
    const { container } = show(card());
    expect(screen.getByRole("article").firstElementChild?.contains(figureOf(container))).toBe(true);
  });

  it("US-QS-32 · SG-PHOTO-01 the picture box is the full width of the card, with no cap from the height of the window", () => {
    const { container } = show(card());
    expect(boxOf(container).className).toContain("w-full");
    expect(boxOf(container).className).not.toContain("dvh");
    expect(boxOf(container).className).not.toContain("mx-auto");
  });

  it("US-POK-01 no picture is shown in grey: an uncaught card has no photo, a caught one shows it in colour", () => {
    const { container, rerender } = show(card());
    expect(container.innerHTML).not.toContain("grayscale");
    rerender(ui(card(CAUGHT)));
    expect(screen.getByRole("img")).toBeTruthy();
    expect(container.innerHTML).not.toContain("grayscale");
  });

  it("US-QS-32 · SG-TYPE-04 the catch badge may wrap inside the card at large text (no nowrap, never wider than the card)", () => {
    show(card());
    const badge = badgeLine("#007 · noch nicht gefangen").parentElement as HTMLElement;
    expect(badge.className).toContain("whitespace-normal");
    expect(badge.className).toContain("max-w-full");
  });
});

describe("US-QS-32 · SG-PHOTO-03 the picture credit sits directly under the picture (F-0135)", () => {
  it("US-QS-32 · SG-PHOTO-03 the credit is the caption right after the box, before the number, and its link leads to the Wikipedia page", () => {
    const { container } = show(card(CAUGHT));
    const caption = figureOf(container).querySelector("figcaption") as HTMLElement;
    expect(caption.textContent).toBe("Bild: Wikipedia (CC BY-SA)");
    expect(caption.previousElementSibling).toBe(boxOf(container));
    expect(caption.querySelector("a")?.getAttribute("href")).toBe(
      "https://de.wikipedia.org/wiki/Ficus_benjamina",
    );
    expect(
      caption.compareDocumentPosition(screen.getByText(/^#007/)) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("US-QS-32 · SG-TOUCH-01 the credit link is a 44 px target", () => {
    const { container } = show(card(CAUGHT));
    const link = figureOf(container).querySelector("figcaption a") as HTMLElement;
    expect(link.className).toContain("min-h-11");
  });

  it("US-QS-32 · SG-PHOTO-03 a picture without a known page names source and license under it, without a link", () => {
    const { container } = show(card({ ...CAUGHT, sourceUrl: null }));
    expect(figureOf(container).querySelector("figcaption")?.textContent).toBe(
      "Bild: Wikipedia (CC BY-SA), Link unbekannt",
    );
    expect(figureOf(container).querySelector("a")).toBeNull();
  });

  it("US-QS-32 · SG-PHOTO-03 a card without a picture has no picture credit, because there is no outside picture to credit", () => {
    const { container } = show(card({ ...CAUGHT, imageUrl: null }));
    expect(figureOf(container).querySelector("figcaption")).toBeNull();
  });
});

describe("US-POK-01 the page of 'Mehr' shows the photo of an uncaught card", () => {
  const details = (c: Card) => render(<CollectorDetails card={c} />);

  it("US-POK-01 an uncaught card with a Wikipedia picture shows it in colour with its credit directly under it", () => {
    const { container } = details(card());
    const img = screen.getByRole("img", { name: "Bild von Ficus benjamina" });
    expect(img.getAttribute("src")).toBe("https://upload.example/ficus.jpg");
    const caption = figureOf(container).querySelector("figcaption") as HTMLElement;
    expect(caption.textContent).toBe("Bild: Wikipedia (CC BY-SA)");
    expect(caption.previousElementSibling).toBe(boxOf(container));
    expect(caption.querySelector("a")?.getAttribute("href")).toBe(
      "https://de.wikipedia.org/wiki/Ficus_benjamina",
    );
    expect(container.innerHTML).not.toContain("grayscale");
  });

  it("US-POK-01 an uncaught card without a picture has no picture and no picture credit on the page", () => {
    const { container } = details(card({ imageUrl: null }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(figureOf(container)).toBeNull();
  });

  it("US-POK-01 a caught card has no picture on the page, its front shows it", () => {
    const { container } = details(card(CAUGHT));
    expect(screen.queryByRole("img")).toBeNull();
    expect(figureOf(container)).toBeNull();
  });
});

describe("US-QS-32 · SG-TOUCH-01 the sources are a section of the details, each source once (F-0135)", () => {
  const withGbif = () => card({ natureRarity: GBIF });
  const sourcesOf = (sheet: ReturnType<typeof within>) =>
    sheet.getByRole("group", { name: "Quellen" });

  it("US-QS-15 · US-QS-32 there is exactly one sources section, and it is the last section of the details", () => {
    const { sheet } = showMore(withGbif());
    expect(sheet.getAllByRole("group", { name: "Quellen" })).toHaveLength(1);
    expect(sheet.getAllByRole("heading", { level: 3 }).at(-1)?.textContent).toBe("Quellen");
  });

  it("US-QS-32 each source appears once in the section, GBIF with its page and Wikipedia with the article", () => {
    const { sheet } = showMore(withGbif());
    const links = within(sourcesOf(sheet)).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["GBIF", "Wikipedia (CC BY-SA)"]);
    // Both GBIF values name one link: the species page of GBIF by the species key of the card, never the interface answer.
    expect(links[0]?.getAttribute("href")).toBe(GBIF_PAGE);
    expect(links[1]?.getAttribute("href")).toBe("https://de.wikipedia.org/wiki/Ficus_benjamina");
    expect(links.every((l) => l.getAttribute("target") === "_blank")).toBe(true);
    expect(links.every((l) => l.getAttribute("rel") === "noopener noreferrer")).toBe(true);
  });

  it("US-POK-13 the GBIF link leads to the species page by the key, opens a new tab without opener, shows the icon and is 44 px", () => {
    const { sheet } = showMore(withGbif());
    const link = within(sourcesOf(sheet)).getByRole("link", { name: "GBIF" });
    expect(link.getAttribute("href")).toBe("https://www.gbif.org/species/42");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.querySelector("svg.lucide-external-link")).not.toBeNull();
    expect(link.className).toContain("min-h-11");
    expect(link.className).toContain("min-w-11");
  });

  it("US-POK-13 another species key gives another species page", () => {
    const { sheet } = showMore(card({ natureRarity: { ...GBIF, gbifKey: 2650374 } }));
    expect(within(sourcesOf(sheet)).getByRole("link", { name: "GBIF" }).getAttribute("href")).toBe(
      "https://www.gbif.org/species/2650374",
    );
  });

  it("US-POK-13 a species key alone, without a category or a count, shows no GBIF source: nothing from GBIF is on the card", () => {
    const { sheet } = showMore(
      card({ natureRarity: { iucn: null, occurrences: null, gbifKey: 42, threatened: false } }),
    );
    expect(sourcesOf(sheet).textContent).not.toContain("GBIF");
  });

  it("US-QS-32 the facts carry no link: the only links of the card are the picture credit and the sources section", () => {
    const { sheet } = showMore(withGbif());
    expect(screen.getAllByRole("link", { hidden: true })).toHaveLength(3);
    expect(within(sourcesOf(sheet)).getAllByRole("link")).toHaveLength(2);
  });

  it("US-QS-32 the retrieval date of the GBIF numbers stays visible in the section", () => {
    const { sheet } = showMore(withGbif());
    expect(sourcesOf(sheet).textContent).toContain("abgerufen 16.10.2026");
  });

  it("US-QS-32 two GBIF values from different days show the older day, never a fresher one than a number has", () => {
    const { sheet } = showMore(
      card({
        natureRarity: {
          ...GBIF,
          occurrences: {
            count: 1231,
            url: "https://api.gbif.org/v1/occurrence/count?taxonKey=42",
            retrievedAt: "2026-10-20T10:00:00.000Z",
          },
        },
      }),
    );
    expect(sourcesOf(sheet).textContent).toContain("abgerufen 16.10.2026");
    expect(sourcesOf(sheet).textContent).not.toContain("20.10.2026");
  });

  it("US-QS-32 · SG-TOUCH-01 the row of links is at least 44 px high and each link target is at least 44 px", () => {
    const { sheet } = showMore(withGbif());
    expect(sourcesOf(sheet).querySelector("h3 + div")?.className).toContain("min-h-11");
    for (const link of within(sourcesOf(sheet)).getAllByRole("link")) {
      expect(link.className).toContain("min-h-11");
      expect(link.className).toContain("min-w-11");
    }
  });

  it("US-QS-32 · SG-ICON-01 the section is secondary text, its links carry the lucide external-link icon, hidden from assistive technology", () => {
    const { sheet } = showMore(withGbif());
    expect(sourcesOf(sheet).className).toContain("text-muted-foreground");
    for (const link of within(sourcesOf(sheet)).getAllByRole("link")) {
      const icon = link.querySelector("svg.lucide-external-link");
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("US-QS-32 the sources are separated by space, not by a dot that would hang at the end of a line or stand alone once the row wraps", () => {
    const { sheet } = showMore(withGbif());
    expect(sourcesOf(sheet).textContent).not.toContain("·");
  });

  it("US-QS-32 the icon follows the last word of its link inside one text run, so it wraps with the text at large text size", () => {
    const { sheet } = showMore(withGbif());
    for (const link of within(sourcesOf(sheet)).getAllByRole("link")) {
      const run = link.firstElementChild as HTMLElement;
      expect(run.tagName).toBe("SPAN");
      const icon = run.querySelector("svg.lucide-external-link") as SVGElement;
      expect(icon).not.toBeNull();
      expect(link.children).toHaveLength(1);
      // The last word and the icon are one nowrap run: the icon never stands alone on a line.
      expect(icon.parentElement?.className).toContain("whitespace-nowrap");
      expect(link.textContent?.endsWith(icon.parentElement?.textContent ?? "?")).toBe(true);
    }
  });

  it("US-QS-32 the section is named 'Quellen' and a species with only a Wikipedia text shows that source alone", () => {
    const { sheet } = showMore();
    expect(
      within(sourcesOf(sheet))
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Wikipedia (CC BY-SA)"]);
  });

  it("US-QS-32 a species with GBIF values but no Wikipedia text has a section with GBIF only", () => {
    const { sheet } = showMore(
      card({ summary: null, imageUrl: null, sourceUrl: null, natureRarity: GBIF }),
    );
    expect(sourcesOf(sheet).textContent).toContain("GBIF");
    expect(sourcesOf(sheet).textContent).not.toContain("Wikipedia");
  });

  it("US-QS-32 · P-10 a Wikipedia text with an address that is not https is named without a link", () => {
    const { sheet } = showMore(card({ imageUrl: null, sourceUrl: "javascript:alert(1)" }));
    expect(within(sourcesOf(sheet)).queryByRole("link")).toBeNull();
    expect(sourcesOf(sheet).textContent).toContain("Wikipedia (CC BY-SA)");
    expect(sourcesOf(sheet).textContent).toContain("Link unbekannt");
  });

  it("US-QS-32 a card with neither GBIF values nor Wikipedia text has no sources section", () => {
    const { sheet } = showMore(card({ summary: null, imageUrl: null, sourceUrl: null }));
    expect(sheet.queryByRole("group", { name: "Quellen" })).toBeNull();
  });
});

describe("US-QS-15 SG-TYPE-05 the catch badge breaks only between its parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the number and the catch are one part each, in a span of their own inside the badge", () => {
    show(card({ state: "caught", caughtDate: { date: "2026-03-12", source: "caught_at" } }));
    const [first] = expectWholeParts(
      badgeLine("#007 · gefangen 12.03.2026"),
      ["#007 ·", "gefangen 12.03.2026"],
      "#007 · gefangen 12.03.2026",
    );
    // The badge is a flex box: the parts stand in a span of their own, so they are not flex items.
    expect(first?.parentElement?.tagName).toBe("SPAN");
    expect(first?.parentElement?.className).not.toMatch(/flex|grid/);
  });

  it("US-QS-15 a card that is not caught, with an approximate date or with an unknown date has the same two parts", () => {
    const { rerender } = show(card());
    expectWholeParts(badgeLine("#007 · noch nicht gefangen"), ["#007 ·", "noch nicht gefangen"]);
    rerender(
      ui(card({ state: "caught", caughtDate: { date: "2026-03-05", source: "created_at" } })),
    );
    expectWholeParts(badgeLine("#007 · gefangen ≈ 05.03.2026"), [
      "#007 ·",
      "gefangen ≈ 05.03.2026",
    ]);
    rerender(ui(card({ state: "caught", caughtDate: { date: null, source: "unknown" } })));
    expectWholeParts(badgeLine("#007 · gefangen, Datum unbekannt"), [
      "#007 ·",
      "gefangen, Datum unbekannt",
    ]);
  });
});
