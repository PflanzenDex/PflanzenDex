// @vitest-environment jsdom
import type { CollectorCard as Card } from "@pflanzendex/core";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CollectorCard } from "../collector-card";
import { PictureSource, licenseName } from "./picture-source";

// US-POK-03, FR-POK-07, SG-PHOTO-03, SG-PHOTO-04: the credit of a catalog picture names author, license and the Commons file.
beforeAll(() => {
  setViewportWidth(360);
});
afterEach(cleanup);

const FILE = "https://commons.wikimedia.org/wiki/File:Ficus_benjamina.jpg";
const ARTICLE = "https://de.wikipedia.org/wiki/Ficus_benjamina";
const credit = (extra: Record<string, unknown> = {}) => ({
  fileUrl: FILE,
  license: "CC-BY-SA-4.0",
  author: "Anna Beispiel",
  ...extra,
});
const source = (
  props: Partial<Parameters<typeof PictureSource>[0]> = {},
): Parameters<typeof PictureSource>[0] => ({
  label: "Bild",
  credit: credit(),
  sourceUrl: ARTICLE,
  shown: true,
  ...props,
});

describe("US-POK-03 the credit of a stored catalog picture", () => {
  it("US-POK-03 SG-PHOTO-03 names the author, the license and the Commons file, and links the file page", () => {
    render(<PictureSource {...source()} />);
    const link = screen.getByRole("link", {
      name: "Bild: Anna Beispiel, CC BY-SA 4.0 (Wikimedia Commons)",
    });
    expect(link.getAttribute("href")).toBe(FILE);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("US-POK-03 SG-PHOTO-04 the link carries the external-link icon after its last word, hidden from assistive technology", () => {
    render(<PictureSource {...source()} />);
    const icon = screen.getByRole("link").querySelector("svg");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.parentElement?.textContent).toBe("Commons)");
  });

  it("US-POK-03 P-08 an unknown author is not named or invented: license and file only", () => {
    render(<PictureSource {...source({ credit: credit({ author: null, license: "CC0-1.0" }) })} />);
    expect(screen.getByRole("link").textContent).toBe("Bild: CC0 1.0 (Wikimedia Commons)");
  });

  it("US-POK-03 the link passes its class on, so the card keeps its 44 px target (SG-TOUCH-01)", () => {
    render(<PictureSource {...source({ className: "inline-flex min-h-11 items-center" })} />);
    expect(screen.getByRole("link").className).toContain("min-h-11");
  });

  it.each([
    ["CC0-1.0", "CC0 1.0"],
    ["CC-BY-4.0", "CC BY 4.0"],
    ["CC-BY-SA-4.0", "CC BY-SA 4.0"],
    ["CC-BY-SA-3.0", "CC BY-SA 3.0"],
    ["CC-BY-2.5", "CC BY 2.5"],
    ["CC-BY-SA-3.0-DE", "CC BY-SA 3.0 DE"],
    ["PD", "gemeinfrei"],
  ])("US-POK-03 the license %s reads %s", (id, name) => expect(licenseName(id)).toBe(name));

  it("US-POK-03 a picture without a stored license keeps the article link as its credit, as before (no license is claimed)", () => {
    render(<PictureSource {...source({ credit: null })} />);
    const link = screen.getByRole("link", { name: "Bild: Wikipedia (CC BY-SA)" });
    expect(link.getAttribute("href")).toBe(ARTICLE);
    cleanup();
    render(<PictureSource {...source({ credit: undefined, sourceUrl: null })} />);
    expect(screen.getByText("Bild: Wikipedia (CC BY-SA), Link unbekannt")).toBeTruthy();
    cleanup();
    const { container } = render(
      <PictureSource {...source({ credit: null, sourceUrl: null, shown: false })} />,
    );
    expect(container.textContent).toBe("");
  });

  it("US-POK-03 a file page that is no page of Commons is never linked", () => {
    render(
      <PictureSource
        {...source({ credit: credit({ fileUrl: "https://evil.example/File:A.jpg" }) })}
      />,
    );
    expect(screen.queryByRole("link", { name: /Wikimedia Commons/ })).toBeNull();
    expect(screen.getByRole("link").getAttribute("href")).toBe(ARTICLE);
  });
});

describe("US-POK-03 SG-PHOTO-03 the collector card credits its stored picture under the picture", () => {
  const card = (extra: Partial<Card> = {}): Card => ({
    number: 7,
    species: "Ficus benjamina",
    state: "caught",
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
    imageUrl: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Ficus_benjamina.jpg",
    sourceUrl: ARTICLE,
    family: "Moraceae",
    caughtDate: { date: "2026-03-12", source: "caught_at" },
    specimenCount: 0,
    natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
    appRarity: null,
    ...extra,
  });
  const show = (c: Card) =>
    render(
      <MemoryRouter>
        <CollectorCard card={c} />
      </MemoryRouter>,
    );

  it("US-POK-03 the caption under the picture is the credit with the Commons file page", () => {
    const { container } = show(card({ imageCredit: credit() as NonNullable<Card["imageCredit"]> }));
    const caption = container.querySelector("figure[data-card-picture] figcaption") as HTMLElement;
    expect(caption.textContent).toBe("Bild: Anna Beispiel, CC BY-SA 4.0 (Wikimedia Commons)");
    expect(caption.querySelector("a")?.getAttribute("href")).toBe(FILE);
  });

  it("US-POK-03 a card whose picture has no stored license keeps the article credit; without a picture there is no credit", () => {
    const plain = show(card({ imageCredit: null }));
    expect(plain.container.querySelector("figcaption")?.textContent).toBe(
      "Bild: Wikipedia (CC BY-SA)",
    );
    cleanup();
    const none = show(
      card({ imageUrl: null, imageCredit: credit() as NonNullable<Card["imageCredit"]> }),
    );
    expect(none.container.querySelector("figcaption")).toBeNull();
  });
});
