import { expect, test } from "@playwright/test";
import { readBaseline } from "../../../support/display/reporter";
import { SCREENS } from "../../../support/display/one-screen/register";
import {
  SIZES,
  evaluate,
  type Baseline,
  type Raw,
  type Size,
} from "../../../support/display/one-screen/judge";
import {
  buildBaseline,
  judgeBaseline,
  judgeScreen,
  lostScreen,
} from "../../../support/display/one-screen/baseline";
import { registerSelfTests } from "./one-screen.register";
import { replySelfTests } from "./one-screen.reply";
import { firstSelfTests, goodFirst } from "./one-screen.first";
import { layoutSelfTests } from "./one-screen.layout";
import { layerSelfTests } from "./one-screen.phone";
import { measuredSelfTests, sizeSelfTests } from "./one-screen.size";
import { sidewaysSelfTests } from "./one-screen-sideways";
import { laterSelfTests } from "./one-screen.checks";
// Registers the browser self-tests of the settle (US-QG-01, issue 2429) and of the waits (issue 3271): they run in the gate's browser.
import "./one-screen.rendered";
import "./one-screen.settle";

// The self-tests of the one-screen gate (QG-U8). They judge no screen, so one shard of a sharded run has them (US-QG-02, issue 3307;
// uiGateSpecs in run-specs.ts); a run without shards always does. The screens are in one-screen.spec.ts.
test.describe.configure({ mode: "parallel", timeout: 150_000 });

const sizeOf = (name: string) => SIZES.find((s) => s.name === name) as Size;

const raw = (over: Partial<Raw>): Raw => ({
  ...{ scrollHeight: 640, innerHeight: 640, scrollWidth: 360, innerWidth: 360, rem: 16 },
  ...{ scrollers: [], sideways: [], markers: [], pagers: [] },
  ...{ pageEl: "main", hEl: "div", paint: null, first: goodFirst() },
  ...over,
});

// The comparison with the baseline needs no browser: this self-test pins its rules (FR-QG-17).
test.describe("QG-U8 self-test: the one-screen judgement", () => {
  const size = sizeOf("360x640");
  const none: Baseline = { maxEntries: 0, entries: [] };

  // From 768 px the page and every region still fit; on a phone the first screen is judged instead (issue 1854).
  const tablet = sizeOf("768x1024");
  const rawTablet = (over: Partial<Raw>) =>
    raw({
      ...{ innerHeight: 1024, scrollHeight: 1024, innerWidth: 768, scrollWidth: 768 },
      ...over,
    });

  test("QG-U8 US-QS-32 the page is one scroll view: its height is free from 768 px up", () => {
    expect(evaluate("s", tablet, rawTablet({ scrollHeight: 1025 })).failures).toEqual([]);
    const tall = evaluate("s", tablet, rawTablet({ scrollHeight: 1536, pageEl: "ul.list" }));
    expect(tall.page).toBe(1.5);
    expect(tall.failures).toEqual([]);
  });

  test("QG-U8 the 1920 px cap needs a painted width of at most 1921 px, centered", () => {
    const cap = sizeOf("2560x1440");
    const paint = (left: number, right: number) => ({
      left,
      right,
      clientWidth: 2560,
      leftEl: "aside",
      rightEl: "div",
    });
    expect(evaluate("s", cap, raw({ paint: paint(320, 2240) })).failures).toEqual([]);
    expect(evaluate("s", cap, raw({ paint: paint(0, 2560) })).failures[0]).toContain(
      "cap exceeded",
    );
    expect(evaluate("s", cap, raw({ paint: paint(0, 1920) })).failures[0]).toContain(
      "cap exceeded",
    );
  });

  test("QG-U8 a new failure, a worse one and a stale entry are violations; a known one is not", () => {
    const box = { el: "main.flex-1", marked: false, scroll: 1200, client: 600 };
    const failing = evaluate("s", tablet, rawTablet({ scrollers: [box] }));
    expect(judgeScreen([failing], none)).toHaveLength(1);
    const listed = buildBaseline([failing]);
    expect(judgeScreen([failing], listed)).toEqual([]);
    const worse = evaluate("s", tablet, rawTablet({ scrollers: [{ ...box, scroll: 1800 }] }));
    expect(judgeScreen([worse], listed)[0]).toContain("worse than the baseline");
    const fits = evaluate("s", tablet, rawTablet({}));
    expect(judgeScreen([fits], listed)[0]).toContain("fits now");
  });

  test("QG-U8 the baseline only shrinks and names only screens and sizes that exist", () => {
    const entry = { screen: "s", size: size.name, page: 2, inner: 1 };
    const grown: Baseline = { maxEntries: 0, entries: [entry] };
    const known = new Set(["s"]);
    const sizes = new Set([size.name]);
    expect(judgeBaseline(grown, known, sizes)[0]).toContain("only shrinks");
    expect(judgeBaseline({ maxEntries: 1, entries: [entry] }, known, sizes)).toEqual([]);
    expect(judgeBaseline({ maxEntries: 1, entries: [entry] }, new Set(), sizes)[0]).toContain(
      "unknown screen",
    );
  });

  test("QG-U8 the checked-in baseline is consistent with the register", () => {
    const sizes = new Set(SIZES.map((s) => s.name));
    expect(judgeBaseline(readBaseline(), new Set(SCREENS.map((s) => s.id)), sizes)).toEqual([]);
  });
});

test("QG-U8 self-test: a borderline entry that fits in one run does not flip the gate", () => {
  const tablet = sizeOf("768x1024");
  const at = (scrollHeight: number) =>
    evaluate(
      "s",
      tablet,
      raw({ ...{ innerHeight: 1024, innerWidth: 768, scrollWidth: 768 }, scrollHeight }),
    );
  const listed = buildBaseline([at(1040)]);
  expect(judgeScreen([at(1024)], listed)).toEqual([]);
  const unstable = buildBaseline([at(1536)]);
  expect(judgeScreen([at(1024)], unstable, true)).toEqual([]);
});

sidewaysSelfTests(raw, sizeOf);
firstSelfTests(raw, sizeOf);
layerSelfTests(raw, sizeOf);
sizeSelfTests(raw, sizeOf);
layoutSelfTests();
measuredSelfTests(raw, sizeOf);
registerSelfTests();
replySelfTests();

test("QG-U8 self-test: a screen that lands on Heute instead of its path is named", () => {
  expect(lostScreen("http://x/account/data", "http://x/today")).toContain("landed on /today");
  expect(lostScreen("http://x/today?sheet=plan", "http://x/today")).toBeNull();
});

laterSelfTests(); // of the layout shift (US-QS-14), the load check and the navigation (US-QS-32)
