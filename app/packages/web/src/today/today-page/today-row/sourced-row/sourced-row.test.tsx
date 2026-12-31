// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { TodayItem } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import {
  SourceLinkContext,
  type OutsideSourceLink,
} from "@/shared/patterns/elements/source-links/source-link-context";
import { TodayRow } from "../today-row";

afterEach(cleanup);

const Link: OutsideSourceLink = ({ href, name }) => <a href={href}>{name}</a>;

const URL = "https://www.rhs.org.uk/problems/reversion";

const warning: TodayItem = {
  id: "variegation:e1",
  kind: "variegation_warning",
  specimenId: "e1",
  specimenName: "Monstera Albo",
  text: "„Monstera Albo“: 3 ganz grüne Blätter in Folge.",
  nextAction: "Schneide den grün gewordenen Trieb ganz heraus.",
  target: "variegation",
  sources: [
    {
      about: "Grüne Triebe",
      name: "Royal Horticultural Society (englisch)",
      url: URL,
      retrievedAt: "2026-12-31",
    },
  ],
};

const show = (bare?: boolean) =>
  render(
    <SourceLinkContext.Provider value={Link}>
      <MemoryRouter>
        <GroupedList>
          {bare ? (
            <li>
              <TodayRow item={warning} bare />
            </li>
          ) : (
            <TodayRow item={warning} />
          )}
        </GroupedList>
      </MemoryRouter>
    </SourceLinkContext.Provider>,
  );

describe("US-VAR-08 a variegation warning as a row of Heute", () => {
  it("US-VAR-08 says what is wrong and the next step and opens the variegation history of the plant", () => {
    show();
    const link = screen.getByRole("link", { name: /Panaschierung prüfen/ });
    expect(link.getAttribute("href")).toBe("/collection/plant/e1?tab=verlauf&course=variegation");
    expect(link.textContent).toContain("3 ganz grüne Blätter in Folge.");
    expect(link.textContent).toContain("Schneide den grün gewordenen Trieb");
  });

  it("US-VAR-08 keeps the link to the source outside the link of the row", () => {
    show();
    const source = screen.getByRole("link", { name: "Royal Horticultural Society (englisch)" });
    expect(source.getAttribute("href")).toBe(URL);
    const row = screen.getByRole("link", { name: /Panaschierung prüfen/ });
    expect(row.contains(source)).toBe(false);
    expect(document.querySelector("a a")).toBeNull();
  });

  it("US-VAR-08 is no list item of its own inside a list that wraps it", () => {
    show(true);
    const row = screen.getByRole("link", { name: /Panaschierung prüfen/ });
    const wrapper = row.closest("li") as HTMLElement;
    expect(wrapper.parentElement?.closest("li")).toBeNull();
    expect(wrapper.querySelector(":scope > li")).toBeNull();
  });
});
