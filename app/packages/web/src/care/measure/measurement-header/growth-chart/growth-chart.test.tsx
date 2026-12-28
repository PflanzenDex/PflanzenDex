// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { MeasurementRow, Quality } from "@pflanzendex/core";
import { afterEach, describe, expect, it } from "vitest";
import { NBSP } from "@/shared/lib/format";
import { GrowthChart } from "./growth-chart";

afterEach(cleanup);
const m = (date: string, value: number, quality: Quality): MeasurementRow => ({
  id: `${date}-${value}`,
  specimenId: "e1",
  date,
  value,
  quality,
  note: null,
  ratedBy: "keeper",
  photo: null,
});

/** 29 to 31 cm over 53 days: the series of issue 2701, oldest first. */
const SLOW = [
  m("2026-01-01", 29, "healthy"),
  m("2026-01-14", 29.5, "healthy"),
  m("2026-01-30", 30, "healthy"),
  m("2026-02-10", 30.5, "healthy"),
  m("2026-02-23", 31, "healthy"),
];
/** The course as the server sends it: newest first. */
const newestFirst = (rows: MeasurementRow[]) => [...rows].reverse();

/** The visible texts of the chart: every element without children below the picture. */
const leafTexts = () =>
  [...screen.getByRole("img").querySelectorAll("*")]
    .filter((el) => el.childElementCount === 0)
    .map((el) => el.textContent ?? "")
    .filter((text) => text !== "");

/** The place of a marker in its plot, as a number of percent: the custom properties `--top` and `--left` (DS-32). */
const percent = (el: Element, side: "top" | "left") =>
  parseFloat((el as HTMLElement).style.getPropertyValue(`--${side}`));
/** The text of the range line; read as plain text, because the query by text folds the no-break space into a space. */
const rangeText = () => document.querySelector("[data-range]")?.textContent;
const marker = (index: number) => document.querySelectorAll("[data-point]")[index] as HTMLElement;

describe("US-WAC-05 history chart with marking of etiolated measurements", () => {
  it("fewer than two measurements: says what is needed instead of an empty chart (P-09)", () => {
    render(<GrowthChart measurements={[m("2026-01-01", 10, "healthy")]} />);
    expect(screen.getByText(/ab der 2\. Messung/i)).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("draws value over time in date order, newest-first input included", () => {
    render(
      <GrowthChart
        measurements={[
          m("2026-01-21", 12, "healthy"),
          m("2026-01-11", 11, "healthy"),
          m("2026-01-01", 10, "healthy"),
        ]}
      />,
    );
    const chart = screen.getByRole("img");
    expect(chart.getAttribute("aria-label")).toContain("3 Messungen");
    expect(chart.getAttribute("aria-label")).toContain("01.01.2026");
    expect(chart.getAttribute("aria-label")).toContain("21.01.2026");
    expect(chart.querySelectorAll("[data-point]")).toHaveLength(3);
    const lefts = [...chart.querySelectorAll("[data-point]")].map((el) => percent(el, "left"));
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    expect(lefts[0]).toBe(0);
    expect(lefts[2]).toBe(100);
  });

  it("marks etiolated measurements apart from healthy ones, not by colour alone", () => {
    render(
      <GrowthChart
        measurements={[
          m("2026-01-01", 10, "healthy"),
          m("2026-01-11", 12, "etiolated"),
          m("2026-01-21", 12.5, "etiolated"),
        ]}
      />,
    );
    const marked = document.querySelectorAll('[data-point="etiolated"]');
    expect(marked).toHaveLength(2);
    expect(document.querySelectorAll('[data-point="healthy"]')).toHaveLength(1);
    expect(screen.getByText(/Raute.*vergeilt/i)).toBeTruthy();
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("2 davon vergeilt/dünn");
  });

  it("US-WAC-05 a conspicuous point has the shape of an etiolated one; the legend and the text alternative name the quality", () => {
    render(
      <GrowthChart
        measurements={[
          m("2026-01-01", 10, "etiolated"),
          m("2026-01-11", 12, "healthy"),
          m("2026-01-21", 12.5, "conspicuous"),
        ]}
      />,
    );
    const shape = (quality: Quality) =>
      document.querySelector(`[data-point="${quality}"]`)?.className;
    expect(shape("conspicuous")).toContain("rotate-45");
    expect(shape("conspicuous")).toBe(shape("etiolated"));
    expect(screen.getByText(/Raute: vergeilt\/dünn oder auffällig/)).toBeTruthy();
    const label = screen.getByRole("img").getAttribute("aria-label");
    expect(label).toContain("1 davon vergeilt/dünn, 1 davon auffällig");
  });
});

describe("US-QS-15 SG-CHART-01 the growth chart has dates, a value range, the newest value and a zero axis", () => {
  it("US-QS-15 SG-CHART-01 the first and the last date stand as text under the plot, the first at the left", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    const [first, last] = [screen.getByText("01.01.2026"), screen.getByText("23.02.2026")];
    expect(first.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The dates come after the plot in the reading order, so they sit under it.
    expect(
      marker(0).compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("US-QS-15 SG-CHART-01 the value range with its unit is visible text: low and high, the unit once", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    expect(rangeText()).toBe(`29–31${NBSP}cm`);
  });

  it("US-QS-15 SG-CHART-01 the newest point is labelled with its value, level with the point", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    const label = document.querySelector("[data-newest]") as HTMLElement;
    expect(label.textContent).toBe(`31${NBSP}cm`);
    // The label sits at the height of the newest marker: its level (0 at the head line, 1 at the foot line) is the marker's.
    const newest = marker(4);
    expect(newest.getAttribute("data-point")).toBe("healthy");
    expect(parseFloat(label.style.getPropertyValue("--level"))).toBeCloseTo(
      percent(newest, "top") / 100,
      5,
    );
    // The newest point is the last in time, so the label stands in the room right of the plot, not over the line.
    expect(percent(newest, "left")).toBe(100);
  });

  it("US-QS-15 SG-CHART-01 the value axis starts at zero: 0 cm at the foot, the highest reading at the head", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    const axis = [...document.querySelectorAll("[data-axis]")];
    expect(axis.map((el) => el.getAttribute("data-axis"))).toEqual(["max", "zero"]);
    expect(axis.map((el) => el.textContent)).toEqual([`31${NBSP}cm`, `0${NBSP}cm`]);
  });

  it("US-QS-15 SG-CHART-01 a small change looks small: 29 to 31 cm stay in the top part of the plot", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    const tops = [...document.querySelectorAll("[data-point]")].map((el) => percent(el, "top"));
    expect(tops[4]).toBe(0);
    expect(tops[0]).toBeCloseTo((2 / 31) * 100, 5);
    // The lowest reading is nowhere near the foot of the plot (the old chart put it on the bottom edge).
    expect(Math.max(...tops)).toBeLessThan(10);
  });

  it("US-QS-15 SG-CHART-01 P-08 every text comes from the readings: dates, the range, the highest, the newest and zero", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    expect(leafTexts().sort()).toEqual(
      [
        "01.01.2026",
        "23.02.2026",
        `31${NBSP}cm`, // the head of the value axis
        `31${NBSP}cm`, // the newest point
        `0${NBSP}cm`,
        `29–31${NBSP}cm`,
      ].sort(),
    );
    // The one word before the range is the only text that is no reading.
    expect(screen.getByRole("img").textContent).toContain(`Werte: 29–31${NBSP}cm`);
  });

  it("US-QS-15 issue 2729 the range line may wrap after its dash, so it stays in the box at a large text size", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    const range = document.querySelector("[data-range]") as HTMLElement;
    expect(range.classList.contains("whitespace-nowrap")).toBe(false);
    // The number stays with its unit (SG-TYPE-07).
    expect(range.textContent).toBe(`29–31${NBSP}cm`);
  });

  it("US-QS-15 SG-CHART-01 a flat range shows one value, all points on one line at the top", () => {
    render(
      <GrowthChart
        measurements={[
          m("2026-01-01", 30, "healthy"),
          m("2026-01-15", 30, "healthy"),
          m("2026-02-01", 30, "healthy"),
        ]}
      />,
    );
    expect(rangeText()).toBe(`30${NBSP}cm`);
    expect(screen.queryByText(/–/)).toBeNull();
    const tops = [...document.querySelectorAll("[data-point]")].map((el) => percent(el, "top"));
    expect(tops).toEqual([0, 0, 0]);
  });

  it("US-QS-15 SG-CHART-01 two readings on one day: one date, both points in the middle, the newest one labelled", () => {
    render(
      <GrowthChart
        measurements={[m("2026-01-01", 22, "healthy"), m("2026-01-01", 20, "healthy")]}
      />,
    );
    expect(screen.getAllByText("01.01.2026")).toHaveLength(1);
    const lefts = [...document.querySelectorAll("[data-point]")].map((el) => percent(el, "left"));
    expect(lefts).toEqual([50, 50]);
    // The server sends the newest first: the first row of a day is the newest reading of that day.
    expect(document.querySelector("[data-newest]")?.textContent).toBe(`22${NBSP}cm`);
    expect(rangeText()).toBe(`20–22${NBSP}cm`);
  });

  it("US-QS-15 SG-CHART-01 readings of zero: one axis label 0 cm at the foot, no invented scale", () => {
    render(
      <GrowthChart measurements={[m("2026-01-01", 0, "healthy"), m("2026-02-01", 0, "healthy")]} />,
    );
    const axis = [...document.querySelectorAll("[data-axis]")];
    expect(axis.map((el) => el.getAttribute("data-axis"))).toEqual(["zero"]);
    expect([...document.querySelectorAll("[data-point]")].map((el) => percent(el, "top"))).toEqual([
      100, 100,
    ]);
  });

  it("US-QS-15 SG-CHART-01 values with decimals read with a comma and a unit that stays with the number", () => {
    render(
      <GrowthChart
        measurements={[m("2026-01-01", 12.5, "healthy"), m("2026-02-01", 13, "healthy")]}
      />,
    );
    expect(rangeText()).toBe(`12,5–13${NBSP}cm`);
    expect(document.querySelector("[data-newest]")?.textContent).toBe(`13${NBSP}cm`);
  });

  it("US-QS-15 SG-CHART-01 etiolated points keep their own shape, also among the labelled ones", () => {
    render(
      <GrowthChart
        measurements={newestFirst([
          m("2026-01-01", 29, "healthy"),
          m("2026-01-14", 29.5, "etiolated"),
          m("2026-02-23", 31, "healthy"),
        ])}
      />,
    );
    const healthy = document.querySelector('[data-point="healthy"]') as HTMLElement;
    const etiolated = document.querySelector('[data-point="etiolated"]') as HTMLElement;
    expect(healthy.className).toContain("rounded-full");
    expect(etiolated.className).toContain("rotate-45");
    expect(etiolated.className).not.toContain("rounded-full");
    expect(screen.getByText(/Kreis: gesund\. Raute: vergeilt\/dünn/)).toBeTruthy();
  });

  it("US-QS-32 · SG-COLOR-04 · #2729 an etiolated point is amber, never red: red is for errors and destructive actions only", () => {
    render(
      <GrowthChart
        measurements={newestFirst([
          m("2026-01-01", 29, "healthy"),
          m("2026-01-14", 29.5, "etiolated"),
        ])}
      />,
    );
    const etiolated = document.querySelector('[data-point="etiolated"]') as HTMLElement;
    expect(etiolated.className).toContain("border-warning-border");
    expect(etiolated.className).not.toMatch(/destructive|red/);
    // The shape stays the cue (SG-COLOR-05): a hollow diamond beside the filled circle of a healthy point.
    expect(etiolated.className).toContain("bg-background");
  });

  it("US-QS-15 SG-CHART-01 the text alternative names the dates, the range, the newest value and the etiolated count", () => {
    render(
      <GrowthChart
        measurements={newestFirst([
          m("2026-01-01", 29, "healthy"),
          m("2026-01-14", 29.5, "etiolated"),
          m("2026-02-23", 31, "healthy"),
        ])}
      />,
    );
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      `Messverlauf: 3 Messungen von 01.01.2026 bis 23.02.2026, Werte von 29${NBSP}cm bis 31${NBSP}cm, ` +
        `zuletzt 31${NBSP}cm, 1 davon vergeilt/dünn`,
    );
  });

  it("US-QS-15 SG-CHART-01 the labels are text of the page, not text of the drawing: they follow the text size (WCAG 1.4.4)", () => {
    render(<GrowthChart measurements={newestFirst(SLOW)} />);
    const chart = screen.getByRole("img");
    expect(chart.querySelectorAll("svg text")).toHaveLength(0);
    // 12 px (text-xs) and 14 px (text-sm) in rem: no label is below 12 px (SG-TYPE-03).
    for (const el of chart.querySelectorAll("[data-axis], [data-newest], [data-range]"))
      expect(el.closest("[class*='text-xs'], [class*='text-sm']")).not.toBeNull();
  });
});

/** Big values of a tall plant: three digits and a decimal place, the series that squeezed the plot to 0 px (issue 2707). */
const TALL = [
  m("2026-01-01", 85, "healthy"),
  m("2026-01-20", 120, "healthy"),
  m("2026-02-10", 180, "etiolated"),
  m("2026-03-01", 250.5, "healthy"),
];

/**
 * jsdom measures no layout, so these tests read the classes: the compact layout is a container query of the box of the
 * chart (`@max-[<n>rem]:`), and the browser measurement of issue 2707 (320 px, 200 % text) is in the report of the issue.
 */
describe("US-QS-15 SG-CHART-01 issue 2707 the chart has a compact layout when its box is narrow", () => {
  const PREFIX = "@max-[14rem]:";
  /** The classes an element takes in the compact layout, without the prefix of the query. */
  const compact = (el: Element | null | undefined) =>
    (el?.className.split(" ") ?? []).flatMap((c) =>
      c.startsWith(PREFIX) ? [c.slice(PREFIX.length)] : [],
    );
  /** The place of an element in the compact layout: the `order-<n>` class; `NaN` when it has none. */
  const order = (el: Element | null | undefined) =>
    Number(
      compact(el)
        .find((c) => c.startsWith("order-"))
        ?.slice("order-".length),
    );
  const part = (selector: string) => document.querySelector(selector);
  /** The parts in the box of the chart, by the hooks of the labels and of the plot. */
  const parts = () => ({
    box: screen.getByRole("img"),
    grid: part("[data-axis='max']")?.parentElement?.parentElement,
    axis: part("[data-axis='max']")?.parentElement,
    max: part("[data-axis='max']"),
    zero: part("[data-axis='zero']"),
    plot: marker(0).parentElement,
    /** The box that holds the plot and the newest value: they share one place in the compact layout. */
    plotArea: marker(0).parentElement?.parentElement,
    newest: part("[data-newest]")?.parentElement,
    // The box that takes the place of the dates in the grid holds the row of the two dates.
    time: part("[data-time='first']")?.parentElement?.parentElement,
  });

  it("US-QS-15 SG-CHART-01 the box of the chart is a container, and its breakpoints are in rem: they follow the text size", () => {
    render(<GrowthChart measurements={newestFirst(TALL)} />);
    const { box, grid } = parts();
    expect(box.className.split(" ")).toContain("@container");
    const queries = [...box.querySelectorAll("*")].flatMap((el) =>
      el.className
        .toString()
        .split(" ")
        .filter((c) => /^@(max|min)-/.test(c)),
    );
    expect(queries.length).toBeGreaterThan(0);
    // A breakpoint in px would stay put when the text grows, and the chart would meet 200 % text in the wide layout.
    for (const query of queries) expect(query, query).toMatch(/^@max-\[[\d.]+rem\]:/);
    // The grid is below the container, never the container itself: a query reads the box of an ancestor.
    expect(grid?.className.split(" ")).not.toContain("@container");
  });

  it("US-QS-15 SG-CHART-01 the wide layout stays: value axis, plot and newest value in three columns", () => {
    render(<GrowthChart measurements={newestFirst(TALL)} />);
    const { grid, plot, max } = parts();
    expect(grid?.className).toContain("grid-cols-[auto_minmax(0,1fr)_auto]");
    expect(grid?.className.split(" ")).toContain("grid");
    expect(plot?.className).toContain("my-2");
    expect(max?.parentElement?.className.split(" ")).toContain("flex-col");
  });

  it("US-QS-15 SG-CHART-01 a narrow box: the plot takes a full line, the labels wrap onto lines instead of leaving the box", () => {
    render(<GrowthChart measurements={newestFirst(TALL)} />);
    const { grid, plot, plotArea, zero, time } = parts();
    // A row of items that wrap: a label that has no room goes to the next line, it never overflows the box.
    expect(compact(grid)).toEqual(expect.arrayContaining(["flex", "flex-wrap"]));
    for (const el of [plotArea, zero, time])
      expect(compact(el), el?.textContent ?? "plot").toContain("basis-full");
    // Half a marker of room at both sides: the points at the ends of the plot stay inside the box of the chart.
    expect(compact(plot)).toContain("mx-2");
    // The value axis gives up its own column: its labels become items of the row.
    expect(compact(parts().axis)).toContain("contents");
  });

  it("US-QS-15 SG-CHART-01 a narrow box: the highest and the newest value above the plot, zero and the dates under it", () => {
    render(<GrowthChart measurements={newestFirst(TALL)} />);
    const { max, plotArea, zero, time } = parts();
    const places = [max, plotArea, zero, time].map(order);
    expect(places.every(Number.isInteger)).toBe(true);
    expect(order(max)).toBeLessThan(order(plotArea));
    expect(order(zero)).toBeGreaterThan(order(plotArea));
    expect(order(time)).toBeGreaterThan(order(plotArea));
  });

  it("US-QS-32 · #2729 a narrow box: the newest value lies over the plot at its right end, at the height of its point, above it where the line comes from below", () => {
    render(<GrowthChart measurements={newestFirst(TALL)} />);
    const label = document.querySelector("[data-newest]") as HTMLElement;
    const { newest, plotArea } = parts();
    // The label shares the box of the plot, so its level is the level of the point, as in the wide layout.
    expect(newest?.parentElement).toBe(plotArea);
    expect(compact(newest)).toEqual(expect.arrayContaining(["absolute", "my-0", "ps-0"]));
    expect(label.className).toContain("top-[calc(var(--plot)*var(--level))]");
    expect(label.getAttribute("data-side")).toBe("above");
    expect(compact(label)).toContain("-translate-y-[calc(100%+0.5rem)]");
    expect(compact(label)).not.toContain("static");
  });

  it("US-QS-32 · #2729 a narrow box: where the line comes down to the newest point (a smaller value), the label stands below the point, off the line", () => {
    render(
      <GrowthChart
        measurements={newestFirst([m("2026-01-01", 30, "healthy"), m("2026-02-01", 20, "healthy")])}
      />,
    );
    const label = document.querySelector("[data-newest]") as HTMLElement;
    expect(label.getAttribute("data-side")).toBe("below");
    expect(compact(label)).toContain("translate-y-2");
    expect(compact(label)).not.toContain("-translate-y-[calc(100%+0.5rem)]");
  });

  it("US-QS-15 SG-CHART-01 P-08 the compact layout adds no text and no value, and the reading order stays", () => {
    render(<GrowthChart measurements={newestFirst(TALL)} />);
    // The order classes change the picture only: the texts stay in the order of the document, with the values of the readings.
    expect(leafTexts()).toEqual([
      `250,5${NBSP}cm`, // the head of the value axis
      `0${NBSP}cm`,
      `250,5${NBSP}cm`, // the newest point
      "01.01.2026",
      "01.03.2026",
      `85–250,5${NBSP}cm`,
    ]);
    const { max, plot, newest, time } = parts();
    const dom = [max, plot, newest, time];
    dom.slice(1).forEach((el, i) => {
      expect(dom[i]?.compareDocumentPosition(el as Node) ?? 0).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
  });
});
