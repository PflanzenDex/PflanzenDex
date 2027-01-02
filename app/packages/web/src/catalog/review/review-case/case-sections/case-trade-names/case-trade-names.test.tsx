// @vitest-environment jsdom
import type { ReviewTradeName } from "@pflanzendex/core";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { NOW, entry, list, server, token } from "../../../review.test-helpers";
import { ReviewCasePage } from "../../review-case";

/** The case page at `/review/:caseId`; the app gives the link of the source lines, as on the species page. */
const show = (at = "/review/c1") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route
          path="/review/:caseId"
          element={
            <ReviewCasePage
              api="http://api"
              token={token}
              now={() => NOW}
              sourceLink={(href, text) => <a href={href}>{text}</a>}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );

const source = (over: Partial<NonNullable<ReviewTradeName["source"]>> = {}) => ({
  source: "shop" as const,
  link: "https://shop.example/monstera",
  license: "CC BY 4.0",
  retrievedOn: "2026-10-01",
  ...over,
});
const name = (over: Partial<ReviewTradeName> & { name: string }): ReviewTradeName => ({
  source: source(),
  fromName: null,
  ...over,
});
const withNames = (...tradeNames: ReviewTradeName[]) => list([entry({ tradeNames })]);

const HEADING = "Auch verkauft als";
const section = () => screen.findByRole("region", { name: HEADING });
const rows = async () =>
  within(await section())
    .getAllByRole("listitem")
    .map((li) => li.textContent);
const loaded = () => screen.findByRole("region", { name: "Entscheiden" });

beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-VAR-01 the review case shows the trade names of the entry", () => {
  it("US-VAR-01 a name shows its source as a link under it", async () => {
    server(withNames(name({ name: "Monstera Galaxy" })));
    show();
    const names = await section();
    expect(within(names).getByText("Monstera Galaxy")).toBeTruthy();
    expect(names.textContent).toContain("Quelle: Händler");
    const link = within(names).getByRole("link", { name: "Händler" });
    expect(link.getAttribute("href")).toBe("https://shop.example/monstera");
  });

  it("US-VAR-01 names of one source share a row; another source has its own", async () => {
    server(
      withNames(
        name({ name: "Monstera Galaxy" }),
        name({ name: "Monstera Nebula" }),
        name({
          name: "Monstera Comet",
          source: source({ source: "register", link: "https://register.example/comet" }),
        }),
      ),
    );
    show();
    expect(await rows()).toEqual([
      "Monstera Galaxy, Monstera Nebula Quelle: Händler",
      "Monstera Comet Quelle: Sortenregister",
    ]);
  });

  it("US-VAR-01 · P-08 a name without a stored source says unbekannt", async () => {
    server(withNames(name({ name: "Monstera Galaxy", source: null })));
    show();
    const names = await section();
    expect(names.textContent).toContain("Quelle: unbekannt");
    expect(within(names).queryByRole("link")).toBeNull();
  });

  it("US-VAR-01 a source that is no web address is not a link", async () => {
    server(
      withNames(name({ name: "Monstera Galaxy", source: source({ link: "javascript:alert(1)" }) })),
    );
    show();
    const names = await section();
    expect(names.textContent).toContain("Quelle: Händler");
    expect(within(names).queryByRole("link")).toBeNull();
  });

  it("US-VAR-01 a name from an earlier Latin name says so, with the name in italics", async () => {
    server(
      withNames(name({ name: "Monstera Galaxy", source: null, fromName: "Dracaena trifasciata" })),
    );
    show();
    const names = await section();
    expect(names.textContent).toContain("Früher unter Dracaena trifasciata geführt");
    expect(within(names).getByText("Dracaena trifasciata").tagName).toBe("I");
  });

  it("US-VAR-01 names of different origin are never one row, with or without a source", async () => {
    server(
      withNames(
        name({ name: "Alpha", source: null }),
        name({ name: "Beta", source: null, fromName: "Dracaena trifasciata" }),
        name({ name: "Gamma", source: null, fromName: "Dracaena zeylanica" }),
        name({ name: "Delta" }),
        name({ name: "Epsilon", fromName: "Dracaena trifasciata" }),
      ),
    );
    show();
    expect(await rows()).toEqual([
      "Delta Quelle: Händler",
      "Alpha Quelle: unbekannt",
      "Epsilon Quelle: Händler Früher unter Dracaena trifasciata geführt",
      "Beta Quelle: unbekannt Früher unter Dracaena trifasciata geführt",
      "Gamma Quelle: unbekannt Früher unter Dracaena zeylanica geführt",
    ]);
  });

  it("US-VAR-01 the names stand after the texts of the proposal and before the decision", async () => {
    server(withNames(name({ name: "Monstera Galaxy" })));
    show();
    await loaded();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Angaben",
      "Beschreibung",
      HEADING,
      "Entscheiden",
    ]);
  });

  it("US-VAR-01 an operator batch shows its trade names too", async () => {
    server(list([entry({ tradeNames: [name({ name: "Monstera Galaxy" })] }, "curated", "b1")], 0));
    show("/review/b1");
    expect((await section()).textContent).toContain("Monstera Galaxy");
  });

  it("US-VAR-01 an entry without trade names has no section of them", async () => {
    server(withNames());
    show();
    await loaded();
    expect(screen.queryByRole("region", { name: HEADING })).toBeNull();
  });

  it("US-VAR-01 an entry whose content may not be read shows no names", async () => {
    server(list([entry({ species: null, tradeNames: [name({ name: "Monstera Galaxy" })] })]));
    show();
    await screen.findByText(/Inhalt dieses Vorschlags ist nicht verfügbar/);
    expect(screen.queryByText("Monstera Galaxy")).toBeNull();
    expect(screen.queryByRole("region", { name: HEADING })).toBeNull();
  });
});
