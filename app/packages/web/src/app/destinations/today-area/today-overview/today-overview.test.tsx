// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { TitleLine, TodaySummary } from "./today-overview";

afterEach(() => {
  cleanup();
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
  it("US-QS-15 at 360 px each category of the summary is one part, also the one that did not load", () => {
    setViewportWidth(360);
    const { container } = render(
      <TodaySummary
        treatmentFirst={false}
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
        treatmentFirst={false}
        treatments={{ status: "ready", count: 0, urgent: undefined }}
        watering={{ status: "ready", count: 1 }}
        hints={{ status: "ready", count: 0 }}
      />,
    );
    expect(container.querySelector("[data-meta-part]")).toBeNull();
    expect(plain(container.textContent)).toBe("1 Pflanze zu gießen");
  });
});

describe("US-QS-18 Q-39 the summary under the title always names the treatments (issue 1875)", () => {
  const summary = (treatmentFirst: boolean) =>
    render(
      <TodaySummary
        treatmentFirst={treatmentFirst}
        treatments={{ status: "ready", count: 2, urgent: 1 }}
        watering={{ status: "ready", count: 1 }}
        hints={{ status: "ready", count: 0 }}
      />,
    ).container.querySelector("p") as HTMLParagraphElement;

  it("US-QS-18 Q-39 with a treatment on the row the summary still counts it and carries no warning tint: the amber row is the cue", () => {
    const line = summary(true);
    expect(plain(line.textContent)).toContain("2 Behandlungen offen, davon 1 überfällig");
    expect(line.className).toContain("text-muted-foreground");
    expect(line.className).not.toContain("bg-warning");
  });

  it("US-QS-18 Q-39 with another item on the row an overdue treatment tints the summary", () => {
    const line = summary(false);
    expect(plain(line.textContent)).toContain("2 Behandlungen offen, davon 1 überfällig");
    expect(line.className).toContain("bg-warning");
  });
});
