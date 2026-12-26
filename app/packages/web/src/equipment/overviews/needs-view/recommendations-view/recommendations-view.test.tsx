// @vitest-environment jsdom
import { cleanup, render as plainRender, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { RecommendationsView } from "./recommendations-view";

afterEach(cleanup);

const render = (ui: ReactElement) => plainRender(<MemoryRouter>{ui}</MemoryRouter>);

const rec = {
  needId: "supply:1",
  productId: "soil-1",
  name: "Kakteenerde",
  manufacturer: "Erdewerk",
  reason: "„Erde“ wird knapp.",
  label: "Empfehlung" as const,
  source: "https://example.org/erde",
  retrievedOn: "2026-10-01",
  price: { cents: 599, source: "Erdewerk Preisliste", retrievedOn: "2026-10-02" },
  nextAction: "Vergleiche Kakteenerde.",
};

describe("US-EQU-10 recommendations view", () => {
  it("US-EQU-10 labels each suggestion and shows reason, source, date and a sourced price, without a link", () => {
    const { container } = render(
      <RecommendationsView data={{ recommendations: [rec], needs: [{}] }} />,
    );
    expect(screen.getByText("Empfehlung")).toBeTruthy();
    expect(screen.getByText("Grund: „Erde“ wird knapp.")).toBeTruthy();
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "P" &&
          plain(el.textContent) === "Quelle: https://example.org/erde · Stand 01.10.2026",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/5,99 € \(Quelle: Erdewerk Preisliste, Stand 02.10.2026\)/),
    ).toBeTruthy();
    expect(container.querySelector("a")).toBeNull();
  });

  it("US-EQU-10 shows no price line when the product has none", () => {
    render(
      <RecommendationsView data={{ recommendations: [{ ...rec, price: null }], needs: [{}] }} />,
    );
    expect(screen.queryByText(/Preis:/)).toBeNull();
  });

  it("US-QS-32 F-0154 the section is absent when there is no recommendation: no heading, no empty line, whether or not a need exists", () => {
    const { container, rerender } = render(
      <RecommendationsView data={{ recommendations: [], needs: [{}, {}] }} />,
    );
    expect(screen.queryByRole("heading", { name: "Empfehlungen zu deinem Bedarf" })).toBeNull();
    expect(screen.queryByText(/Noch keine Empfehlung/)).toBeNull();
    expect(container.querySelector("section")).toBeNull();
    rerender(
      <MemoryRouter>
        <RecommendationsView data={{ recommendations: [], needs: [] }} />
      </MemoryRouter>,
    );
    expect(container.querySelector("section")).toBeNull();
    expect(screen.queryByText(/nichts fehlt/)).toBeNull();
  });

  it("US-QS-32 F-0154 the section with its heading appears as soon as there is a recommendation", () => {
    render(<RecommendationsView data={{ recommendations: [rec], needs: [{}] }} />);
    expect(screen.getByRole("heading", { name: "Empfehlungen zu deinem Bedarf" })).toBeTruthy();
  });
});

describe("US-QS-15 SG-TYPE-05 the source line of a suggestion breaks only between its parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the source and the date of the state are one part each", () => {
    setViewportWidth(360);
    render(<RecommendationsView data={{ recommendations: [rec], needs: [{}] }} />);
    const line = screen.getByText(
      (_, el) =>
        el?.tagName === "P" &&
        plain(el.textContent) === "Quelle: https://example.org/erde · Stand 01.10.2026",
    );
    expectWholeParts(
      line,
      ["Quelle: https://example.org/erde ·", "Stand 01.10.2026"],
      "Quelle: https://example.org/erde · Stand 01.10.2026",
    );
  });
});
