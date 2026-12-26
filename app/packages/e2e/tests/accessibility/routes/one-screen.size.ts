import { expect } from "@playwright/test";
import { test } from "../../../support/display/one-screen/sign-in";
import {
  buildBaseline,
  judgeBaseline,
  judgeScreen,
} from "../../../support/display/one-screen/baseline";
import { evaluate, type Raw, type Size } from "../../../support/display/one-screen/judge";
import type { Content, Layout, Sized } from "../../../support/display/one-screen/judge.types";

// Self-test of the size floors of the one-screen gate (issue 2431, P-S, US-QS-15, QG-U8): pure, no browser. A picture, a text
// box, a row or a name below its floor fails as rule `size`, even when nothing overflows. Registered from one-screen-self-test.spec.ts.
// It also holds the judgement of the layout rule (issue 2645), because that rule is a floor of the same kind: the rule itself is
// tested in one-screen.layout.ts, here its place in `evaluate` and in the baseline.

const empty: Sized = { pictures: [], texts: [], rows: [], names: [] };

/** Two content boxes of the frame that lie over one another: the card and the row of buttons of the match deck (#2637). */
const at = (el: string, top: number, bottom: number, owner: number): Content => ({
  ...{ el, top, bottom, left: 32, right: 328, scope: 0, owner, within: [] },
});
const overlap: Layout = {
  contents: [at("article", 205, 553, 1), at("div.border-t", 237, 446, 2)],
  short: [],
};

/** The layout rule in `evaluate` and in the baseline (issue 2645): a failure is rule `layout`, a listed one is known, a gone one is stale. */
function layoutJudgeTests(raw: (over: Partial<Raw>) => Raw, sizeOf: (name: string) => Size): void {
  const phone = sizeOf("360x640");
  test.describe("QG-U8 US-QS-15 self-test: layout failures in the judgement", () => {
    test("QG-U8 US-QS-15 content boxes over one another fail as rule layout at the phone, at 200 % text and at a tablet", () => {
      for (const name of ["360x640", "360x640@200%", "1024x768"]) {
        const r = evaluate("s", sizeOf(name), raw({ layout: overlap }));
        expect(r.rules, name).toEqual(["layout"]);
        expect(r.failures[0], name).toContain("article and div.border-t lie over one another");
      }
    });

    test("QG-U8 US-QS-15 #2637: a card box shorter than its content fails as rule layout at 200 % text", () => {
      const collapsed = { el: "div.relative.min-h-0", scroll: 553, client: 16, lowest: "article" };
      const layout: Layout = { contents: [], short: [{ ...collapsed, into: "div.border-t" }] };
      const r = evaluate("s", sizeOf("360x640@200%"), raw({ layout }));
      expect(r.rules).toEqual(["layout"]);
      expect(r.failures[0]).toContain("div.relative.min-h-0 is 16 px high around 553 px");
    });

    test("QG-U8 US-QS-15 a layout failure that the baseline lists is known, an unlisted one is new, a gone one is stale", () => {
      const failing = evaluate("s", phone, raw({ layout: overlap }));
      expect(judgeScreen([failing], { maxEntries: 0, entries: [] })[0]).toContain(
        "lie over one another",
      );
      const listed = buildBaseline([failing]);
      expect(listed.entries[0]?.rules).toEqual(["layout"]);
      expect(judgeScreen([failing], listed)).toEqual([]);
      expect(judgeScreen([evaluate("s", phone, raw({}))], listed)[0]).toContain("fits now");
    });

    test("QG-U8 US-QS-15 a measurement without layout data and an empty layout pass", () => {
      expect(evaluate("s", phone, raw({})).failures).toEqual([]);
      expect(evaluate("s", phone, raw({ layout: { contents: [], short: [] } })).failures).toEqual(
        [],
      );
    });
  });
}

export function sizeSelfTests(
  raw: (over: Partial<Raw>) => Raw,
  sizeOf: (name: string) => Size,
): void {
  test.describe("QG-U8 US-QS-15 self-test: size floors", () => {
    const phone = sizeOf("360x640");
    const zoomed = sizeOf("360x640@200%");
    const judge = (sized: Partial<Sized>, size = phone) =>
      evaluate("s", size, raw({ sized: { ...empty, ...sized } }));

    test("QG-U8 US-QS-15 the 53x40 card picture of #2383 fails, a full-width 4:3 picture passes", () => {
      const small = judge({ pictures: [{ el: "figure", width: 53, height: 40 }] });
      expect(small.rules).toEqual(["size"]);
      expect(small.failures[0]).toContain("53 px x 40 px");
      expect(judge({ pictures: [{ el: "figure", width: 328, height: 246 }] }).failures).toEqual([]);
    });

    test("QG-U8 US-QS-15 a picture that is not 4:3 fails", () => {
      expect(judge({ pictures: [{ el: "figure", width: 328, height: 160 }] }).rules).toEqual([
        "size",
      ]);
    });

    test("QG-U8 US-QS-15 the 1 to 2 px rows of #2315 fail, also at 200 % text", () => {
      expect(judge({ rows: [{ el: "div", height: 2 }] }).rules).toEqual(["size"]);
      expect(judge({ rows: [{ el: "div", height: 1 }] }, zoomed).rules).toEqual(["size"]);
      expect(judge({ rows: [{ el: "div", height: 72 }] }).failures).toEqual([]);
    });

    test("QG-U8 US-QS-15 a text box under one line and a name under 96 px fail", () => {
      expect(judge({ texts: [{ el: "span", height: 4, lineHeight: 24 }] }).rules).toEqual(["size"]);
      expect(judge({ texts: [{ el: "span", height: 23.5, lineHeight: 24 }] }).failures).toEqual([]);
      expect(judge({ names: [{ el: "span", width: 12 }] }).rules).toEqual(["size"]);
      expect(judge({ names: [{ el: "span", width: 180 }] }).failures).toEqual([]);
    });

    test("QG-U8 US-QS-15 a listed size failure that fits now is stale", () => {
      const before = buildBaseline([judge({ rows: [{ el: "div", height: 2 }] })]);
      const now = judge({ rows: [{ el: "div", height: 72 }] });
      expect(judgeScreen([now], before)[0]).toContain("fits now");
    });
  });
  layoutJudgeTests(raw, sizeOf);
}

/** The baseline side of issues 2427 and 2431: a not-measured screen is never listed, and a debt entry names a real issue. */
export function measuredSelfTests(
  raw: (over: Partial<Raw>) => Raw,
  sizeOf: (name: string) => Size,
): void {
  test.describe("QG-U8 US-QS-15 self-test: not measured and debt entries", () => {
    const phone = sizeOf("360x640");
    test("QG-U8 US-QS-15 a not-measured first screen is never baselined (issue 2427)", () => {
      const lost = evaluate("s", phone, raw({ first: null }));
      expect(lost.rules).toEqual(["measured"]);
      expect(buildBaseline([lost]).entries).toEqual([]);
      const listed = {
        maxEntries: 1,
        entries: [
          { screen: "s", size: phone.name, page: 1, inner: 1, rules: ["measured" as const] },
        ],
      };
      expect(judgeScreen([lost], listed)[0]).toContain("not measured");
      expect(judgeBaseline(listed, new Set(["s"]), new Set([phone.name]))[0]).toContain(
        "never baselined",
      );
    });

    test("QG-U8 US-QS-15 an entry's debt issue must be a positive number", () => {
      const entry = { screen: "s", size: phone.name, page: 1, inner: 1, issue: 0 };
      expect(
        judgeBaseline(
          { maxEntries: 1, entries: [entry] },
          new Set(["s"]),
          new Set([phone.name]),
        )[0],
      ).toContain("no valid issue");
    });
  });
}
