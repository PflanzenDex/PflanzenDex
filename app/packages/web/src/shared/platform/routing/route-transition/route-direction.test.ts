// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { routeDirection } from "./route-direction";

const at = (pathname: string, state: unknown = null) => ({ pathname, state });
const PUSH = { action: "PUSH", delta: 1 };
const BACK = { action: "POP", delta: -1 };
const FORWARD = { action: "POP", delta: 1 };

describe("US-QS-14 · the direction of a route change (SG-MOTION-09, HIG: a tab is a place, not a step in a stack)", () => {
  it("US-QS-14 a page pushed below the tab it was opened from is a push, its Back is a pop", () => {
    expect(routeDirection(at("/collection"), at("/collection/plant/p1"), PUSH)).toBe("push");
    expect(routeDirection(at("/collection/plant/p1"), at("/collection"), BACK)).toBe("pop");
    expect(routeDirection(at("/discover"), at("/discover/species/s1"), PUSH)).toBe("push");
    expect(routeDirection(at("/account"), at("/account/settings"), PUSH)).toBe("push");
    expect(routeDirection(at("/account"), at("/operator"), PUSH)).toBe("push");
  });

  it("US-QS-14 a step forward in the browser history is a push, not a pop", () => {
    expect(routeDirection(at("/collection"), at("/collection/plant/p1"), FORWARD)).toBe("push");
  });

  it("US-QS-14 a Back whose step size is unknown is a pop", () => {
    const back = { action: "POP", delta: null };
    expect(routeDirection(at("/collection/plant/p1"), at("/collection"), back)).toBe("pop");
  });

  it("US-QS-14 a switch between two start pages of the bar is a tab switch, in either history direction", () => {
    expect(routeDirection(at("/today"), at("/collection"), PUSH)).toBe("tab");
    expect(routeDirection(at("/friends"), at("/account"), PUSH)).toBe("tab");
    expect(routeDirection(at("/discover"), at("/collection"), BACK)).toBe("tab");
    expect(routeDirection(at("/collection"), at("/discover"), FORWARD)).toBe("tab");
  });

  it("US-QS-14 a tap on the bar while a pushed page is open is a tab switch too", () => {
    expect(routeDirection(at("/collection/plant/p1"), at("/today"), PUSH)).toBe("tab");
    expect(routeDirection(at("/discover/species/s1"), at("/friends"), PUSH)).toBe("tab");
  });

  it("US-QS-14 a link from another tab into a pushed page is a push, and its Back to that tab's start is a pop", () => {
    expect(routeDirection(at("/today"), at("/collection/plant/p1"), PUSH)).toBe("push");
    expect(routeDirection(at("/collection/plant/p1"), at("/today"), BACK)).toBe("pop");
  });

  it("US-QS-14 the pages of a role belong to Konto, so they are pushed below it and no tab of their own", () => {
    expect(routeDirection(at("/account"), at("/review"), PUSH)).toBe("push");
    expect(routeDirection(at("/review"), at("/account"), BACK)).toBe("pop");
    expect(routeDirection(at("/review"), at("/today"), PUSH)).toBe("tab");
  });

  it("US-QS-14 addresses that belong to no tab move like pages of one stack", () => {
    expect(routeDirection(at("/unlock/a"), at("/unlock/b"), PUSH)).toBe("push");
    expect(routeDirection(at("/unlock/b"), at("/unlock/a"), BACK)).toBe("pop");
  });
});
