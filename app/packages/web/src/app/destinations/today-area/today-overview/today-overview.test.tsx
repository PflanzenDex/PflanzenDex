// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { TitleLine, TodaySummary, TreatmentsEntry } from "./today-overview";

afterEach(() => {
  cleanup();
});

const renderEntry = () =>
  render(
    <MemoryRouter>
      <TreatmentsEntry treatments={{ status: "ready", count: 2, urgent: 1 }} />
    </MemoryRouter>,
  );

describe("US-QS-32 the Behandlungen row of the treatment card keeps the warning tone (SG-COLOR-04, SG-STATE-03)", () => {
  it("US-QS-32 the row is in the warning tone: warning text and background, and no grey hover fill", () => {
    renderEntry();
    const row = screen.getByRole("link", { name: /^Behandlungen/ });
    expect(row.className).toContain("bg-warning");
    expect(row.className).toContain("text-warning-foreground");
    expect(row.className).not.toContain("hover:bg-muted");
  });

  it("US-QS-32 the word Behandlungen stays whole at a larger text size: it never breaks inside itself (issue 1113)", () => {
    renderEntry();
    const title = screen.getByText("Behandlungen", { selector: "span" });
    expect(title.className).toContain("whitespace-nowrap");
    expect(title.className).toContain("[overflow-wrap:normal]");
  });

  it("US-QS-18 FX-41.3 the row is a link to the page Behandlungen: no dialog, no popup", () => {
    renderEntry();
    const row = screen.getByRole("link", { name: /^Behandlungen/ });
    expect(row.getAttribute("href")).toBe("/today/treatments");
    expect(row.getAttribute("aria-haspopup")).toBeNull();
    expect(row.getAttribute("aria-expanded")).toBeNull();
  });
});

describe("US-QS-32 · F-0070 the line under the title of Heute is the summary, or the achievement notice in its place", () => {
  it("US-QS-32 · F-0070 the slot of the notice comes first and hides itself while empty; the summary hides while the slot holds the notice", () => {
    render(
      <TitleLine notice={<div data-slot="" className="peer empty:hidden" />}>
        <p>2 Gießen</p>
      </TitleLine>,
    );
    const slot = document.querySelector("[data-slot]") as HTMLElement;
    const line = screen.getByText("2 Gießen").parentElement as HTMLElement;
    expect(slot.nextElementSibling).toBe(line);
    expect(slot.className.split(" ")).toEqual(expect.arrayContaining(["peer", "empty:hidden"]));
    // The wrapper takes no room of its own: no summary, no wrapper (no gap in the column); a notice hides the summary.
    expect(line.className.split(" ")).toEqual(
      expect.arrayContaining(["empty:hidden", "peer-[:not(:empty)]:hidden"]),
    );
  });

  it("US-QS-32 · F-0070 without a notice slot the summary shows as before, in no wrapper that adds a gap", () => {
    render(
      <TitleLine>
        <p>2 Gießen</p>
      </TitleLine>,
    );
    expect(screen.getByText("2 Gießen")).toBeTruthy();
    expect(document.querySelector("[data-slot]")).toBeNull();
  });
});

describe("US-QS-15 SG-TYPE-05 the lines of the Heute overview break only between their parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the count and the overdue ones of the Behandlungen row are one part each", () => {
    setViewportWidth(360);
    renderEntry();
    const row = screen.getByRole("link", { name: /^Behandlungen/ });
    expectWholeParts(row, ["2 ·", "1 überfällig"]);
  });

  it("US-QS-15 SG-TYPE-04 the meta line of the Behandlungen row hyphenates at German syllables, so 'überfällig' never breaks inside a letter (issue 2661)", () => {
    setViewportWidth(360);
    renderEntry();
    const row = screen.getByRole("link", { name: /^Behandlungen/ });
    const boxes = expectWholeParts(row, ["2 ·", "1 überfällig"]);
    // The part stays one part with the no-break space; a part wider than the column then breaks at a syllable ("überfäl-lig").
    expect(boxes[1]?.textContent).toBe("1\u00A0überfällig");
    // The meta line is the element around the parts: syllable hyphens first, any letter only as the last resort.
    const meta = boxes[0]?.parentElement as HTMLElement;
    expect(meta.className.split(" ")).toEqual(
      expect.arrayContaining(["hyphens-auto", "[overflow-wrap:anywhere]"]),
    );
  });

  it("US-QS-15 at 360 px each category of the summary is one part, also the one that did not load", () => {
    setViewportWidth(360);
    const { container } = render(
      <TodaySummary
        withTreatments
        treatments={{ status: "ready", count: 2, urgent: 1 }}
        watering={{ status: "ready", count: 3 }}
        hints={{ status: "error", count: 0 }}
      />,
    );
    expectWholeParts(
      container,
      [
        "2 Behandlungen offen, davon 1 überfällig ·",
        "3 Pflanzen zu gießen ·",
        "Fehlt noch: nicht geladen",
      ],
      "2 Behandlungen offen, davon 1 überfällig · 3 Pflanzen zu gießen · Fehlt noch: nicht geladen",
    );
  });

  it("US-QS-15 a summary with one category stays one plain text", () => {
    setViewportWidth(360);
    const { container } = render(
      <TodaySummary
        withTreatments={false}
        treatments={{ status: "ready", count: 0, urgent: undefined }}
        watering={{ status: "ready", count: 1 }}
        hints={{ status: "ready", count: 0 }}
      />,
    );
    expect(container.querySelector("[data-meta-part]")).toBeNull();
    expect(plain(container.textContent)).toBe("1 Pflanze zu gießen");
  });
});
