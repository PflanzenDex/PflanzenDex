// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { CollectorRank, TopicRows } from "./collector-rank";

afterEach(cleanup);

describe("US-POK-10 collector rank and progress", () => {
  it("US-POK-10 shows rank, caught count, progress bar and the species missing until the next rank", () => {
    render(<CollectorRank caught={12} />);
    expect(screen.getByText("Setzling")).toBeTruthy();
    expect(screen.getByText("12 Arten gefangen, Gesamtzahl unbekannt")).toBeTruthy();
    expect(screen.queryByText(/von unbekannt/)).toBeNull();
    expect(screen.getByText("Noch 3 bis „Jungpflanze“")).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "Fortschritt bis Jungpflanze" });
    expect(bar.getAttribute("aria-valuenow")).toBe("70");
  });

  it("US-POK-10 without a tree it says the totals and orders are unknown and why (P-08, P-10)", () => {
    render(<CollectorRank caught={0} />);
    expect(screen.getByText("Keimling")).toBeTruthy();
    expect(screen.getByText(/Ordnungen: unbekannt/)).toBeTruthy();
    expect(screen.getByText(/Baum der Arten ist noch nicht aufgebaut/)).toBeTruthy();
  });

  it("US-POK-10 with a tree it shows N / M (P %) and k of K orders", () => {
    render(
      <CollectorRank
        caught={30}
        tree={{ speciesTotal: 600, speciesCaught: 30, orderTotal: 42, ordersDiscovered: 7 }}
      />,
    );
    expect(screen.getByText("30 von 600 Arten gefangen (5 %)")).toBeTruthy();
    expect(screen.getByText("7 von 42 Ordnungen entdeckt")).toBeTruthy();
    expect(screen.queryByText(/noch nicht aufgebaut/)).toBeNull();
    expect(screen.queryByText(/zählt noch nicht, weil/)).toBeNull();
  });

  it("US-POK-10 a caught species outside the tree is named as not counted yet, and N and P count the tree only (owner decision 2026-11-07)", () => {
    render(
      <CollectorRank
        caught={6}
        tree={{ speciesTotal: 4, speciesCaught: 4, orderTotal: 2, ordersDiscovered: 2 }}
      />,
    );
    expect(screen.getByText("4 von 4 Arten gefangen (100 %)")).toBeTruthy();
    expect(
      screen.getByText(
        "2 gefangene Arten zählen noch nicht, weil sie nicht im Baum der Arten stehen.",
      ),
    ).toBeTruthy();
  });

  it("US-POK-10 one caught species outside the tree is named in the singular", () => {
    render(
      <CollectorRank
        caught={3}
        tree={{ speciesTotal: 4, speciesCaught: 2, orderTotal: 2, ordersDiscovered: 2 }}
      />,
    );
    expect(screen.getByText("2 von 4 Arten gefangen (50 %)")).toBeTruthy();
    expect(
      screen.getByText("1 gefangene Art zählt noch nicht, weil sie nicht im Baum der Arten steht."),
    ).toBeTruthy();
  });

  it("US-POK-10 the top rank has no next rank", () => {
    render(<CollectorRank caught={100} />);
    expect(screen.getByText("Botaniker")).toBeTruthy();
    expect(screen.getByText("Höchster Rang erreicht")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("US-QS-22 the rows above the species lead to their pages (US-QS-32, #1657, issue 1855)", () => {
  const rows = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

  it("US-QS-22 the row of the rank leads to the page Fortschritt and names what it opens", () => {
    rows(<TopicRows caught={3} uncounted={0} />);
    const link = screen.getByRole("link", { name: "Keimling – Fortschritt" });
    expect(link.getAttribute("href")).toBe("/collection/progress");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-POK-10 the plants that do not count yet are named on the row of the rank (P-10)", () => {
    rows(<TopicRows caught={3} uncounted={2} />);
    expect(
      screen.getByRole("link", { name: /– Fortschritt 2 Pflanzen zählen noch nicht$/ }),
    ).toBeTruthy();
  });

  it("US-QS-22 · SG-STATE-02 · issue 3272 the rank row keeps the room of the uncounted line, so nothing under it moves", () => {
    rows(<TopicRows caught={3} uncounted={0} />);
    const name = screen.getByRole("link", { name: "Keimling – Fortschritt" });
    expect(name.querySelector(".min-h-12")?.textContent).toBe("Keimling – Fortschritt");
    cleanup();
    rows(<TopicRows caught={3} uncounted={1} />);
    // With the line the row has its two lines of its own: no room is added on top.
    expect(screen.getByRole("link", { name: /1 Pflanze/ }).querySelector(".min-h-12")).toBeNull();
  });

  it("US-QS-22 the row Sammlerkarten leads to the cards and carries the number of the cards", () => {
    rows(
      <TopicRows
        caught={1}
        uncounted={0}
        tree={{ speciesTotal: 600, speciesCaught: 1, orderTotal: 42, ordersDiscovered: 1 }}
      />,
    );
    const link = screen.getByRole("link", { name: "Sammlerkarten 600" });
    expect(link.getAttribute("href")).toBe("/collection/cards");
  });

  it("US-QS-22 without the tree the row Sammlerkarten has no number (P-08)", () => {
    rows(<TopicRows caught={1} uncounted={0} />);
    expect(screen.getByRole("link", { name: "Sammlerkarten" })).toBeTruthy();
  });
});
