// @vitest-environment jsdom
import type { MatchCard as Card } from "@pflanzendex/core";
import { cleanup, fireEvent, render as renderPlain, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { renderInRouter as render } from "@/shared/testing/render-in-router/render-in-router";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { MatchCard } from "./match-card";
import { MatchDetails } from "./match-details/match-details";

beforeAll(() => setViewportWidth(360));

afterEach(cleanup);

/** A match card as the API answers it; the picture fields are the catalog's (US-QS-32). */
const card = (extra: Record<string, unknown> = {}) =>
  ({
    ownerName: "Ben",
    offerId: "o1",
    specimenId: "s1",
    type: "cutting",
    mode: "swap",
    wish: null,
    note: null,
    offeredAt: "2026-10-08T10:00:00.000Z",
    photosShared: false,
    specimenName: "Ableger",
    speciesLatin: "Aloe vera",
    speciesGerman: "Echte Aloe",
    health: { treatmentOpen: false, lastTreated: null },
    phase: null,
    lack: true,
    onWishlist: true,
    requested: false,
    reasons: [{ kind: "wishlist", species: "Aloe vera", reasoning: null }],
    imageUrl: "https://upload.wikimedia.org/aloe.jpg",
    imageSourceUrl: "https://de.wikipedia.org/wiki/Aloe_vera",
    ...extra,
  }) as unknown as Card;

const bothWays = {
  kind: "both_ways",
  giverName: "Ben",
  offerId: "x1",
  specimenId: "s9",
  speciesLatin: "Ficus lyrata",
  speciesGerman: "Geigenfeige",
};
const wishlist = { kind: "wishlist", species: "Aloe vera", reasoning: null };

/** The picture box of the card, the first child of its figure. */
const boxOf = (container: HTMLElement) =>
  container.querySelector("figure[data-card-picture]")?.firstElementChild as HTMLElement;

/** The details of "Mehr" as the page shows them (`MatchCardPage`): the card's own `MatchDetails`, with no router around it. */
const details = (c: Card) => within(renderPlain(<MatchDetails card={c} />).container);

/** The address and the state of the router, so a test sees where "Mehr" leads. */
function Where() {
  const { pathname, state } = useLocation();
  return (
    <output
      data-testid="where"
      data-pushed={String((state as { pagePushed?: boolean } | null)?.pagePushed === true)}
    >
      {pathname}
    </output>
  );
}

describe("US-QS-32 · SG-PHOTO-01 the match card shows its catalog picture in a 4:3 box", () => {
  it("US-QS-32 · SG-PHOTO-01 a card with a catalog picture shows that picture, with the species as its alternative text", () => {
    const { container } = render(<MatchCard card={card()} />);
    const img = screen.getByRole("img", { name: "Bild von Echte Aloe" });
    expect(img.getAttribute("src")).toBe("https://upload.wikimedia.org/aloe.jpg");
    expect(boxOf(container).className).toContain("aspect-[4/3]");
    expect(boxOf(container).contains(img)).toBe(true);
  });

  it("US-QS-32 · SG-PHOTO-02 a card without a catalog picture shows the drawn placeholder, not an emoji, in the same box", () => {
    const { container } = render(
      <MatchCard card={card({ imageUrl: null, imageSourceUrl: null })} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(boxOf(container).querySelector("svg")).not.toBeNull();
    expect(boxOf(container).className).toContain("aspect-[4/3]");
    expect(container.textContent).not.toContain("🌱");
  });

  it("US-QS-32 · SG-PHOTO-01 · US-TAU-01 the card has its own height: the picture is the full width of the card in its 4:3 box until the deck lowers it, with no size container", () => {
    const { container } = render(<MatchCard card={card()} />);
    const box = boxOf(container);
    expect(box.className).toContain("w-full");
    expect(box.className).toContain("aspect-[4/3]");
    // Only a fitted deck sets the variable that narrows the box (issue 3316).
    expect(box.className).toContain("max-w-(--picture-max)");
    expect(box.getAttribute("style")).toBeNull();
    // The card is as high as its content: a size container would hide the chips under the frame (issue 2777).
    expect(screen.getByRole("article").className).not.toContain("[container-type:size]");
    expect(screen.getByRole("article").className).not.toContain("flex-1");
  });

  it("US-TAU-01 in a fitted stack the names end with '…' where only that saves the scroll (issue 3316)", () => {
    render(
      <MatchCard
        card={card({
          speciesLatin: "Aloe vera",
          speciesGerman: "Echte Aloe",
          ownerName: "Anne-Sophie",
        })}
      />,
    );
    for (const name of [
      screen.getByRole("heading", { name: "Echte Aloe" }),
      screen.getByText("Aloe vera"),
      screen.getByText(/Anne-Sophie/),
    ])
      expect(name.className).toContain("group-data-[tight]/fit:line-clamp-1");
  });
});

describe("US-QS-32 · SG-PHOTO-03 the Wikipedia credit sits directly under the picture", () => {
  it("US-QS-32 · SG-PHOTO-03 the credit reads 'Bild: Wikipedia (CC BY-SA)', is the caption of the picture, before the name, and links the page of the picture", () => {
    const { container } = render(<MatchCard card={card()} />);
    const figure = container.querySelector("figure[data-card-picture]") as HTMLElement;
    const caption = figure.querySelector("figcaption");
    expect(caption?.textContent).toBe("Bild: Wikipedia (CC BY-SA)");
    expect(caption?.previousElementSibling).toBe(figure.firstElementChild);
    expect(caption?.querySelector("a")?.getAttribute("href")).toBe(
      "https://de.wikipedia.org/wiki/Aloe_vera",
    );
    const name = screen.getByRole("heading", { name: "Echte Aloe" });
    expect(caption?.compareDocumentPosition(name) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("US-POK-03 a stored catalog picture is credited with its author, license and Commons file page, not with the article (SG-PHOTO-03)", () => {
    const { container } = render(
      <MatchCard
        card={card({
          imageCredit: {
            fileUrl: "https://commons.wikimedia.org/wiki/File:Aloe.jpg",
            license: "CC0-1.0",
            author: null,
          },
        })}
      />,
    );
    const caption = container.querySelector("figure[data-card-picture] figcaption");
    expect(caption?.textContent).toBe("Bild: CC0 1.0 (Wikimedia Commons)");
    expect(caption?.querySelector("a")?.getAttribute("href")).toBe(
      "https://commons.wikimedia.org/wiki/File:Aloe.jpg",
    );
  });

  it("US-POK-03 a stored picture of a species without an article keeps the credit with the Commons file page", () => {
    const fileUrl = "https://commons.wikimedia.org/wiki/File:Aloe.jpg";
    const imageCredit = { fileUrl, license: "CC-BY-SA-4.0", author: "Ada Beispiel" };
    render(<MatchCard card={card({ imageSourceUrl: null, imageCredit })} />);
    expect(screen.getByRole("link", { name: /Ada Beispiel/ }).getAttribute("href")).toBe(fileUrl);
    expect(screen.queryByText(/Link unbekannt/)).toBeNull();
  });

  it("US-QS-32 · SG-PHOTO-03 a picture without a known page names its source and license, without a link", () => {
    render(<MatchCard card={card({ imageSourceUrl: null })} />);
    expect(screen.getByText("Bild: Wikipedia (CC BY-SA), Link unbekannt")).toBeTruthy();
  });

  it("US-QS-32 · SG-PHOTO-03 a card without any picture has no credit, because there is no outside picture to credit", () => {
    const { container } = render(
      <MatchCard card={card({ imageUrl: null, imageSourceUrl: null })} />,
    );
    expect(container.querySelector("figcaption")).toBeNull();
  });
});

describe("US-QS-32 · SG-SHAPE-01 the match card has the card radius of the stack under it", () => {
  it("US-QS-32 · SG-SHAPE-01 the match card takes rounded-card, not the tile radius", () => {
    render(<MatchCard card={card()} />);
    const article = screen.getByRole("article");
    expect(article.className).toContain("rounded-card");
    expect(article.className).not.toContain("rounded-xl");
  });
});

describe("US-QS-32 the front of the match card: one reason, the giver, the offer as one fact", () => {
  it("US-QS-32 shows the byline 'Von Ben', and 'Von einem Freund' without a name", () => {
    const { rerender } = render(<MatchCard card={card()} />);
    expect(screen.getByText("Von Ben")).toBeTruthy();
    rerender(<MatchCard card={card({ ownerName: null })} />);
    expect(screen.getByText("Von einem Freund")).toBeTruthy();
  });

  it("US-QS-32 shows the offer as the one fact 'Steckling · Tauschen' and no second fact while no treatment is open", () => {
    render(<MatchCard card={card()} />);
    const facts = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(facts.map((f) => plain(f.textContent))).toEqual(["Steckling · Tauschen"]);
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the offer fact is two parts, the type and the mode, in a box of its own inside the chip (issue 2675)", () => {
    render(<MatchCard card={card()} />);
    const [fact] = within(screen.getByRole("list")).getAllByRole("listitem");
    const [first] = expectWholeParts(
      fact as HTMLElement,
      ["Steckling ·", "Tauschen"],
      "Steckling · Tauschen",
    );
    // The chip is a flex box: the parts stand in a span of their own, so they are not flex items (SG-TYPE-05).
    expect(first?.parentElement?.tagName).toBe("SPAN");
    expect(first?.parentElement?.className).not.toMatch(/flex|grid/);
  });

  it("US-QS-32 an open treatment is the second fact, 'Behandlung offen', without a pest name (the offer has none)", () => {
    render(<MatchCard card={card({ health: { treatmentOpen: true, lastTreated: null } })} />);
    const facts = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(facts.map((f) => plain(f.textContent))).toEqual([
      "Steckling · Tauschen",
      "Behandlung offen",
    ]);
    expect(facts.length).toBeLessThanOrEqual(2);
  });

  it("US-QS-32 the health text, the wish, the note and the dormancy are not on the front", () => {
    render(
      <MatchCard
        card={card({
          wish: "Eine Ficus-Stecklinge",
          note: "Abholung samstags",
          phase: "dormancy",
          health: {
            treatmentOpen: false,
            lastTreated: { reason: "Thripse", doneAt: "2026-03-12" },
          },
        })}
      />,
    );
    expect(screen.queryByText(/Eine Ficus-Stecklinge/)).toBeNull();
    expect(screen.queryByText(/Abholung samstags/)).toBeNull();
    expect(screen.queryByText(/Zuletzt behandelt/)).toBeNull();
    expect(screen.queryByText("Zurzeit in der Ruhephase.")).toBeNull();
  });

  it("US-QS-32 F-0282 a wish reason is one meta line 'Auf deiner Wunschliste' under 'Von Ben', without the species appended", () => {
    const { container } = render(<MatchCard card={card()} />);
    const reason = screen.getByText("Auf deiner Wunschliste");
    expect(reason.tagName).toBe("P");
    expect(screen.queryByText(/Passt in beide Richtungen/)).toBeNull();
    expect(screen.queryByText(/Wunschliste: /)).toBeNull();
    // It stands in the name block, directly after the byline, and not as a badge on the picture.
    expect(reason.previousElementSibling?.textContent).toBe("Von Ben");
    expect(boxOf(container).contains(reason)).toBe(false);
    expect(boxOf(container).children).toHaveLength(1);
    expect(reason.className).toContain("text-sm");
  });

  it("US-QS-32 F-0282 'Passt in beide Richtungen' wins over the wish: it is the one reason line, the wish goes into the details of Mehr", () => {
    const both = card({ reasons: [wishlist, bothWays] });
    render(<MatchCard card={both} />);
    const front = screen.getByRole("article");
    const reason = within(front).getByText("Passt in beide Richtungen");
    expect(reason.tagName).toBe("P");
    expect(reason.previousElementSibling?.textContent).toBe("Von Ben");
    expect(within(front).queryByText("Auf deiner Wunschliste")).toBeNull();
    cleanup();
    const more = details(both);
    expect(more.getByText("Auf deiner Wunschliste")).toBeTruthy();
    expect(more.getByText(/Ben möchte Geigenfeige von dir\./)).toBeTruthy();
  });

  it("US-QS-32 a card with no reason shows no reason line, and no empty box on the picture", () => {
    const { container } = render(<MatchCard card={card({ reasons: [] })} />);
    expect(screen.queryByText("Auf deiner Wunschliste")).toBeNull();
    expect(screen.queryByText("Passt in beide Richtungen")).toBeNull();
    expect(boxOf(container).children).toHaveLength(1);
    expect(screen.getByText("Von Ben").nextElementSibling).toBeNull();
  });

  it("US-QS-32 · SG-TYPE-04 F-0282 a reason line may wrap inside the card at large text (never wider than the card)", () => {
    render(<MatchCard card={card({ reasons: [wishlist, bothWays] })} />);
    const reason = screen.getByText("Passt in beide Richtungen");
    expect(reason.className).toContain("break-words");
    expect(reason.parentElement?.className).toContain("min-w-0");
  });
});

describe("US-TAU-01 · US-QS-32 'Mehr' opens the page of the card, not a sheet", () => {
  it("US-QS-15 · US-QS-32 'Mehr' is named 'Mehr: {title}' and reads 'Mehr'", () => {
    render(<MatchCard card={card()} />);
    expect(screen.getByRole("button", { name: "Mehr: Echte Aloe" }).textContent).toBe("Mehr");
  });

  it("US-TAU-01 · US-QS-32 a tap pushes the page of the offer below the deck, marked as pushed by the app, and opens no dialog", async () => {
    render(
      <>
        <MatchCard card={card()} />
        <Where />
      </>,
      { url: "/friends/match" },
    );
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Echte Aloe" }));
    const where = screen.getByTestId("where");
    expect(where.textContent).toBe("/friends/match/card/o1");
    expect(where.getAttribute("data-pushed")).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · US-QS-08 'Mehr' has the focus when the page opens, so Back finds it again (Safari does not focus a tapped button)", async () => {
    render(<MatchCard card={card()} />);
    const button = screen.getByRole("button", { name: "Mehr: Echte Aloe" });
    // A click event with no pointer before it focuses nothing by itself: the handler focuses the button.
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
  });

  it("US-QS-32 the address of the page carries the id of the offer, encoded", async () => {
    render(
      <>
        <MatchCard card={card({ offerId: "o 1/x" })} />
        <Where />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Mehr: Echte Aloe" }));
    expect(screen.getByTestId("where").textContent).toBe("/friends/match/card/o%201%2Fx");
  });
});

describe("US-QS-15 · US-QS-32 the details of Mehr hold what is not on the front", () => {
  it("US-QS-15 the details hold Gesundheit, Hinweis von {name}, Wunsch von {name} and Gründe", () => {
    const more = details(
      card({
        wish: "Eine Ficus-Stecklinge",
        note: "Abholung samstags",
        phase: "dormancy",
        health: {
          treatmentOpen: false,
          lastTreated: { reason: "Thripse", doneAt: "2026-03-12" },
        },
        reasons: [{ ...wishlist, reasoning: "Steht schon lange auf meiner Liste" }],
      }),
    );
    const names = more.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(["Gesundheit", "Hinweis von Ben", "Wunsch von Ben", "Gründe"]);
    expect(more.getByText("Zuletzt behandelt: Thripse, 12.03.2026")).toBeTruthy();
    expect(more.getByText("Zurzeit in der Ruhephase.")).toBeTruthy();
    expect(more.getByText("Abholung samstags")).toBeTruthy();
    expect(more.getByText("Eine Ficus-Stecklinge")).toBeTruthy();
    expect(more.getByText("Dein Grund: Steht schon lange auf meiner Liste")).toBeTruthy();
  });

  it("US-QS-15 · P-08 without a name the sections say 'einem Freund'; without a wish and a note they are not there", () => {
    const more = details(card({ ownerName: null, wish: "Aloe", note: null }));
    const names = more.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(["Gesundheit", "Wunsch von einem Freund", "Gründe"]);
    expect(more.getByText("Keine Behandlung bekannt")).toBeTruthy();
  });
});

describe("US-QS-32 · SG-TYPE-04 · US-QS-15 the card keeps its width and never scrolls", () => {
  it("US-QS-32 · SG-TYPE-04 the card has one column that shrinks to the card, so the credit wraps instead of widening it", () => {
    render(<MatchCard card={card()} />);
    expect(screen.getByRole("article").className).toContain("grid-cols-[minmax(0,1fr)]");
  });

  it("US-QS-15 · US-QS-32 the front has no scroll region of its own", () => {
    const { container } = render(<MatchCard card={card()} />);
    expect(
      container.querySelectorAll(
        '[class*="overflow-y-auto"], [class*="overflow-auto"], [data-scroll-region]',
      ),
    ).toHaveLength(0);
  });
});

describe("US-TAU-01 · SG-TYPE-06 the name on the front of the card (issue 2175)", () => {
  const heading = (c: Card) => {
    render(<MatchCard card={c} />);
    return screen.getByRole("heading", { level: 2 });
  };

  it("US-TAU-01 · SG-TYPE-08 without a German name the scientific name is the title, in italics, and stands once", () => {
    const h2 = heading(card({ speciesGerman: null }));
    expect(h2.querySelector("i")?.textContent).toBe("Aloe vera");
    expect(screen.getAllByText("Aloe vera")).toHaveLength(1);
  });

  it("US-TAU-01 · P-08 a German name that is the scientific one is none: the title is italic and not doubled", () => {
    const h2 = heading(card({ speciesGerman: "Aloe vera" }));
    expect(h2.querySelector("i")?.textContent).toBe("Aloe vera");
    expect(screen.getAllByText("Aloe vera")).toHaveLength(1);
  });
});
