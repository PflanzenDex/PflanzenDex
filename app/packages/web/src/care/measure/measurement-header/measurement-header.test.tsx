// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { MeasurementRow, MeasurementView } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeasurementHeader } from "./measurement-header";

// US-QS-32 (SG-FEED-01, SG-FEED-05, issue 2940): the fact line "Letzte Messung" of the measure sheet has one shape. Its height
// does not depend on the wording of the date ("am 02.01.2026" before a save, "heute" after it), on the badge "Steckling" or on
// the length of the value, so nothing moves when a save changes them. jsdom has no layout: this test holds the structure that
// gives the fixed shape; the story `care/MeasurementHeader/FactLine` (measurement-header.stories.tsx) measures the boxes in
// the browser. The values are the real texts of the sheet, read through `texts()`.

const NOW = new Date("2026-10-09T12:00:00Z");
const OLD = "2026-01-02";
const TODAY = "2026-10-09";

const row = (value: number, date: string): MeasurementRow => ({
  id: "m1",
  specimenId: "e1",
  date,
  value,
  quality: "healthy",
  note: null,
  ratedBy: "keeper",
  photo: null,
});

const view = (status: "plant" | "cutting", last: MeasurementRow | null): MeasurementView => ({
  specimenId: "e1",
  status,
  growthMeasure: "rosette_diameter",
  etiolationSigns: "Rosette streckt sich.",
  measurements: last ? [last] : [],
  last,
  lastRating: null,
  growth: { count: 0, ratePerYear: null, trend: null, signal: null },
});

/** The fact line as a keeper sees it, with the link line under it as the measure page fills it. */
const fact = (v: MeasurementView) => {
  const { container } = render(
    <MeasurementHeader view={v} action={<a href="/verlauf">Verlauf ansehen</a>} />,
  );
  const dl = container.querySelector("dl");
  const dt = container.querySelector("dt");
  const dd = container.querySelector("dd");
  if (!dl || !dt || !dd) throw new Error("the fact line has no dl, dt and dd");
  return { container, dl, dt, dd };
};

/** The texts of the badges in an element: a badge is a span with a border (the shared `Badge`). */
const badgesOf = (element: Element) =>
  Array.from(element.querySelectorAll("span"))
    .filter((span) => span.className.includes("border"))
    .map((span) => span.textContent);

/** The tags and classes of a subtree with every text replaced by "#": two lines with the same shape differ in words only. */
const shapeOf = (node: Node): string =>
  node instanceof Element
    ? `<${node.tagName.toLowerCase()} class="${node.className}">${Array.from(node.childNodes).map(shapeOf).join("")}</${node.tagName.toLowerCase()}>`
    : "#";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("US-QS-32 · issue 2940 · the fact line of the measure sheet has one shape", () => {
  it.each(["plant", "cutting"] as const)(
    "US-QS-32 a %s: the shape is the same with an old date, with today and with no measurement",
    (status) => {
      const shapes = [row(112.5, OLD), row(112.5, TODAY), null].map((last) =>
        shapeOf(fact(view(status, last)).container),
      );
      expect(new Set(shapes).size).toBe(1);
      cleanup();
    },
  );

  it("US-QS-32 the value and its date are one text of one line, so the date wording cannot add a part that wraps", () => {
    const { dd } = fact(view("plant", row(112.5, OLD)));
    expect(dd.childNodes).toHaveLength(1);
    expect(dd.textContent).toBe("112,5 cm am 02.01.2026");
    cleanup();
    expect(fact(view("plant", row(112.5, TODAY))).dd.textContent).toBe("112,5 cm heute");
  });

  it("US-QS-32 the label is its own text in the label line, directly before the value (the e2e reads dd after it)", () => {
    const { dt, dd } = fact(view("plant", row(12.5, OLD)));
    expect(dt.firstChild?.textContent).toBe("Letzte Messung");
    expect(dt.nextElementSibling).toBe(dd);
  });

  it("US-QS-32 issue 2940 a cutting's badge stands in the label line: the value line never holds it", () => {
    const { dt, dd } = fact(view("cutting", row(112.5, OLD)));
    expect(dt.textContent).toContain("Steckling");
    expect(dd.textContent).not.toContain("Steckling");
    expect(badgesOf(dt)).toEqual(["Steckling"]);
  });

  it("US-QS-32 a plant has no badge; its label line is styled as a cutting's, so a badge adds no line", () => {
    const plant = fact(view("plant", row(12.5, OLD)));
    expect(badgesOf(plant.dt)).toEqual([]);
    const plantClasses = plant.dt.className;
    cleanup();
    expect(fact(view("cutting", row(12.5, OLD))).dt.className).toBe(plantClasses);
    expect(plantClasses).toContain("items-center");
  });

  it("US-QS-32 issue 2940 the label line stands over the value line and neither wraps beside the other", () => {
    const { dt, dd } = fact(view("cutting", row(1234.5, OLD)));
    const box = dt.parentElement;
    expect(dd.parentElement).toBe(box);
    expect(box?.className).toContain("flex-col");
    expect(box?.className).not.toContain("flex-wrap");
  });

  it("US-QS-32 the value is not cut off: no truncate and no nowrap on the value line", () => {
    const { dd } = fact(view("cutting", row(1234.5, OLD)));
    expect(dd.className).not.toMatch(/truncate|whitespace-nowrap|text-ellipsis|overflow-hidden/);
  });

  it("US-QS-32 the link line stands right under the fact block, with no row of its own between them", () => {
    const { container } = fact(view("plant", row(12.5, TODAY)));
    const line = container.querySelector("[data-slot='history-line']");
    expect(line?.textContent).toBe("Verlauf ansehen");
    expect(line?.previousElementSibling?.tagName).toBe("DL");
  });
});

describe("US-QS-32 · SG-TYPE-02 the last value is a field value (#1868)", () => {
  it.each([row(112.5, OLD), null])(
    "US-QS-32 · SG-TYPE-02 the value %o reads at the body size in the foreground colour, never secondary",
    (last) => {
      const { dd } = fact(view("plant", last));
      const classes = dd.className.split(" ");
      expect(classes).toContain("text-base");
      expect(classes).toContain("text-foreground");
      expect(classes).not.toContain("text-muted-foreground");
      expect(classes).not.toContain("text-sm");
    },
  );
});

describe("US-QS-32 · issue 3035 · the growth line has a fixed place beside the link", () => {
  const GROWTH = "12,5 cm gewachsen seit 22.08.2026";
  const withGrowth = (growthSince: string | null) => {
    const { container } = render(
      <MeasurementHeader
        view={view("plant", row(112.5, TODAY))}
        growthSince={growthSince}
        action={<a href="/verlauf">Verlauf ansehen</a>}
      />,
    );
    // The row of the link line is the one box in the slot.
    const line = container.querySelector("[data-slot='history-line']")?.firstElementChild;
    if (!line) throw new Error("the link line is missing");
    return { container, line };
  };

  it("US-QS-32 the link line is the same line with and without the growth: one row, no wrap", () => {
    const before = withGrowth(null);
    const beforeClasses = before.line.className;
    cleanup();
    const after = withGrowth(GROWTH);
    expect(after.line.className).toBe(beforeClasses);
    expect(after.line.className).toContain("items-center");
    expect(after.line.className).not.toMatch(/flex-wrap|flex-col|grid/);
  });

  it("US-QS-32 the link keeps its box when the growth arrives: it comes first and never shrinks", () => {
    const before = withGrowth(null);
    const linkBefore = shapeOf(before.line.firstElementChild as Element);
    cleanup();
    const after = withGrowth(GROWTH);
    expect(shapeOf(after.line.firstElementChild as Element)).toBe(linkBefore);
    expect(after.line.firstElementChild?.className).toContain("shrink-0");
    expect(after.line.firstElementChild?.textContent).toBe("Verlauf ansehen");
  });

  it("US-QS-32 · US-ACH-05 the growth takes the room that is left in the same row in at most two lines, so it is not cut off and adds no row", () => {
    const { line } = withGrowth(GROWTH);
    const growth = line.lastElementChild;
    expect(growth?.textContent).toBe(GROWTH);
    expect(growth?.className).toMatch(/\bmin-w-0\b/);
    expect(growth?.className).toMatch(/\bline-clamp-2\b/);
    expect(growth?.className).not.toMatch(/\btruncate\b/);
    expect(line.children).toHaveLength(2);
  });

  it("US-QS-32 the fact block above the link line is the same shape with the growth and without it", () => {
    const shapeOfFact = (growthSince: string | null) => {
      const { container } = withGrowth(growthSince);
      const dl = container.querySelector("dl");
      cleanup();
      return shapeOf(dl as Element);
    };
    expect(shapeOfFact(GROWTH)).toBe(shapeOfFact(null));
  });
});
