// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { MeasurementRow } from "@pflanzendex/core";
import { afterEach, describe, expect, it } from "vitest";
import { NBSP } from "@/shared/lib/format";
import { GrowthChart } from "./growth-chart";

afterEach(cleanup);
const m = (date: string, value: number, quality: "healthy" | "etiolated"): MeasurementRow => ({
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
