// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { MatchHelpPage } from "./match-help";

// US-QS-32, issue 2769 item 8 (SG-SHEET-01, HIG): the help of the match deck is a read topic, so it is a page below "Passende
// Angebote" with the back chevron, not a sheet. It has no card, so no friend's name: the line says "Ein Freund".

afterEach(cleanup);

const show = () =>
  render(
    <MemoryRouter initialEntries={["/friends/match/help"]}>
      <MatchHelpPage />
    </MemoryRouter>,
  );

describe("US-QS-32 issue 2769 item 8 the page 'So funktionieren Anfragen'", () => {
  it("US-QS-32 the page has the heading 'So funktionieren Anfragen' and no dialog", () => {
    show();
    expect(
      screen.getByRole("heading", { level: 1, name: "So funktionieren Anfragen" }),
    ).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 SG-NAV-04 the chevron leads back to the deck: 'Zurück zu Passende Angebote'", () => {
    show();
    const back = screen.getByRole("link", { name: /Zurück zu Passende Angebote/ });
    expect(back.getAttribute("href")).toBe("/friends/match");
  });

  it("US-QS-15 the four paragraphs of the old sheet stand on the page, in their order", () => {
    show();
    const paragraphs = Array.from(document.querySelectorAll("main p, section p")).map(
      (p) => p.textContent,
    );
    expect(paragraphs).toEqual([
      "Ein Freund erfährt nur von einer Anfrage.",
      "„Anfragen“ fragt das Angebot an, „Ablehnen“ und „Später“ bleiben bei dir gespeichert. Bei Tauschangeboten ergänzt du das Gegenangebot unter Anfragen.",
      "Mit „Später“ legst du eine Karte unter „Später ansehen“ ab; sie kommt am nächsten Tag wieder in den Stapel.",
      "Mit „Ablehnen“ sortierst du eine Karte aus; unter „Abgelehnt“ findest du sie wieder und kannst sie dir noch einmal überlegen.",
    ]);
  });

  it("US-QS-32 · SG-SHAPE-07 the paragraphs stand as far apart as on the help of the friends, 12 px", () => {
    show();
    expect(document.querySelector("main p, section p")?.parentElement?.className).toContain(
      "gap-3",
    );
  });

  it("US-QS-32 P-09 the page names no friend and asks for nothing: it is a read topic", () => {
    show();
    expect(document.body.textContent).not.toMatch(/Ben|Anna/);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
