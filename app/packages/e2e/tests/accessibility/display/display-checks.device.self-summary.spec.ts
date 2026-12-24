import { expect, test } from "@playwright/test";
import { cellName, type Cell } from "../../../support/device-check/device";
import type { CellRecord } from "../../../support/device-check/report.cells";
import {
  countsOf,
  rowOf,
  summaryJson,
  summaryMarkdown,
  type RunMeta,
} from "../../../support/device-check/report.render";

// Self-tests of the device check (US-DEV-01, issue 2504), part 3: the Markdown and JSON summaries, and the table row and the counts
// of a run, say what was measured. Pure: no browser, no server. Parts 1 and 2 are display-checks.device.self.spec.ts and
// display-checks.device.self-checks.spec.ts.

const meta: RunMeta = {
  startedAt: "2026-11-26T10-00-00",
  engine: "chromium",
  filters: "FLOW=water-plant",
  phone: "not asked",
  notes: ["TalkBack by hand."],
};

test.describe("US-DEV-01 self-test: the Markdown and JSON summaries", () => {
  const failing: CellRecord = {
    key: "water-plant-iphone16-light-100",
    cell: {
      kind: "flow",
      id: "water-plant",
      screen: "collection-plant-overview",
      device: "iphone16",
      theme: "light",
      text: "100",
      forced: false,
    },
    status: "fail",
    device: {
      label: "iPhone 16",
      width: 393,
      height: 852,
      measuredWidth: 393,
      measuredHeight: 852,
      rem: 16,
    },
    checks: [
      {
        name: "still: nothing moves under the finger",
        ok: false,
        measured: "5 controls compared",
        detail: "messen moved 28 px up",
      },
    ],
    shots: ["shots/water-plant-iphone16-light-100-screen.png"],
    ms: 1000,
  };

  test("US-DEV-01 the Markdown summary has the table, the failing detail, the screenshots and the limits", () => {
    const md = summaryMarkdown([failing], meta);
    expect(md).toContain("| flow water-plant | iPhone 16, 393x852 | light | 100 % | fail |");
    expect(md).toContain("messen moved 28 px up");
    expect(md).toContain("- shots/water-plant-iphone16-light-100-screen.png");
    expect(md).toContain("## Not checked");
  });

  test("US-DEV-01 the JSON summary carries the counts and every cell", () => {
    const json = JSON.parse(summaryJson([failing], meta)) as {
      counts: Record<string, number>;
      cells: unknown[];
    };
    expect(json.counts["fail"]).toBe(1);
    expect(json.cells.length).toBe(1);
  });
});

const cell: Cell = {
  kind: "flow",
  id: "water-plant",
  screen: "collection-plant-overview",
  device: "iphone16",
  theme: "light",
  text: "100",
  forced: false,
};
const record = (over: Partial<CellRecord>): CellRecord => ({
  key: cellName(cell),
  cell,
  status: "fail",
  device: {
    label: "iPhone 16",
    width: 393,
    height: 852,
    measuredWidth: 393,
    measuredHeight: 852,
    rem: 16,
  },
  checks: [
    {
      name: "still: nothing moves under the finger",
      ok: false,
      measured: "5 controls compared",
      detail: "messen moved 28 px up",
    },
    { name: "no toast for a success", ok: true, measured: "0 toasts" },
  ],
  shots: ["shots/water-plant-iphone16-light-100-screen.png"],
  ms: 1000,
  ...over,
});

test.describe("US-DEV-01 self-test: the table and the counts of the summary", () => {
  test("US-DEV-01 the table row names the flow, the device, the status and the failing check", () => {
    expect(countsOf([record({}), record({ status: "pass", checks: [] })])).toEqual({
      pass: 1,
      fail: 1,
      skipped: 0,
      error: 0,
    });
    const row = rowOf(record({}));
    expect(row).toContain("flow water-plant");
    expect(row).toContain("still: nothing moves under the finger");
    expect(row).toContain("fail");
  });

  test("US-DEV-01 a phone that is not attached is a skipped cell with its reason, not a failure", () => {
    const phone: Cell = { ...cell, kind: "screen", id: "today", screen: "today", device: "phone" };
    const skipped = record({
      cell: phone,
      status: "skipped",
      reason: "no phone attached",
      checks: [],
    });
    expect(countsOf([skipped]).skipped).toBe(1);
    expect(rowOf(skipped)).toContain("skipped no phone attached");
  });
});

test.describe("US-DEV-01 self-test: the size of a device in the table (issue 3009)", () => {
  test("US-DEV-01 (issue 3009) the table row and the Markdown name the size of a device, and a phone not attached names none", () => {
    const tablet = record({
      cell: { ...cell, device: "tablet-portrait" },
      device: {
        label: "iPad 768 x 1024",
        width: 768,
        height: 1024,
        measuredWidth: 768,
        measuredHeight: 1024,
        rem: 16,
      },
    });
    expect(rowOf(tablet)).toContain("| iPad 768 x 1024, 768x1024 | light |");
    expect(summaryMarkdown([tablet], meta)).toContain("| iPad 768 x 1024, 768x1024 | light |");
    const notAttached = record({
      cell: { ...cell, kind: "screen", id: "today", screen: "today", device: "phone" },
      status: "skipped",
      reason: "no phone attached",
      device: {
        label: "Real phone",
        width: 0,
        height: 0,
        measuredWidth: 0,
        measuredHeight: 0,
        rem: 0,
      },
      checks: [],
    });
    expect(rowOf(notAttached)).toContain("| Real phone | light |");
    expect(rowOf(notAttached)).not.toContain("0x0");
  });
});
