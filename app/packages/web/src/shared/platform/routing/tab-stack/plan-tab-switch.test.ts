import { describe, expect, it } from "vitest";
import { BESIDE_LIST } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { ABOVE_HOME, modeChangeState, planTabSwitch } from "./tab-stack";

const marked = { [ABOVE_HOME]: true };

describe("US-QS-14 · SG-NAV-05 a change of mode keeps the place of the page", () => {
  it("US-QS-14 a change of mode on a page beside its list keeps the mark with the focus", () => {
    expect(modeChangeState({ [BESIDE_LIST]: true, keepFocus: true })).toEqual({
      keepFocus: true,
      [BESIDE_LIST]: true,
    });
  });

  it("US-QS-14 a change of mode on a page with the focus alone keeps the focus and no mark", () => {
    expect(modeChangeState({ keepFocus: true })).toEqual({ keepFocus: true });
  });
});

describe("US-QS-32 · SG-NAV-05 how a switch of the tab changes the history", () => {
  it("US-QS-32 without a browser history (a test router) a switch is the plain link", () => {
    expect(planTabSwitch({ idx: undefined, pathname: "/today", state: null }, "/collection")).toBe(
      "push",
    );
  });

  it("US-QS-32 from Heute at the first entry a tab is one step above it", () => {
    expect(planTabSwitch({ idx: 0, pathname: "/today", state: null }, "/collection")).toBe("push");
  });

  it("US-QS-32 from a tab root that lies directly above Heute another tab takes its place", () => {
    expect(planTabSwitch({ idx: 1, pathname: "/collection", state: marked }, "/discover")).toBe(
      "replace",
    );
  });

  it("US-QS-32 from a tab root that lies directly above Heute, Heute is one step back", () => {
    expect(planTabSwitch({ idx: 1, pathname: "/collection", state: marked }, "/today")).toBe(
      "back",
    );
  });

  it("US-QS-32 from a pushed page the stack is built again from Heute", () => {
    expect(
      planTabSwitch({ idx: 2, pathname: "/collection/plant/p7", state: null }, "/discover"),
    ).toBe("rebuild");
    expect(planTabSwitch({ idx: 2, pathname: "/collection/plant/p7", state: null }, "/today")).toBe(
      "rebuild",
    );
  });

  it("US-QS-32 from a first entry that is not Heute (a direct link) Heute is put below it", () => {
    expect(planTabSwitch({ idx: 0, pathname: "/discover", state: null }, "/collection")).toBe(
      "rebuild",
    );
  });

  it("US-QS-32 from an entry at idx 1 that nobody marked the stack is built again", () => {
    expect(planTabSwitch({ idx: 1, pathname: "/today/tasks", state: null }, "/collection")).toBe(
      "rebuild",
    );
  });

  it("US-QS-32 the target Heute at Heute stays where it is", () => {
    expect(planTabSwitch({ idx: 0, pathname: "/today", state: null }, "/today")).toBe("replace");
  });
});
