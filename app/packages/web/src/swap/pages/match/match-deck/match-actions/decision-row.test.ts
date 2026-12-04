import { describe, expect, it } from "vitest";
import { decisionRowClass } from "./decision-row";

describe("US-QS-14 · US-QS-32 the decision row is a toolbar pinned above the tab bar at every text size", () => {
  it("US-QS-14 the row keeps the sticky classes in a tall window, offset by the bar's clearance", () => {
    const row = decisionRowClass();
    expect(row).toContain("tall-window:sticky");
    expect(row).toContain("tall-window:bottom-[var(--bar-clearance,0px)]");
    expect(row).not.toContain("3.5rem");
  });

  it("US-QS-32 · SG-TYPE-04 the row holds no margin of its own at large text: the bar's room is the bottom padding of main", () => {
    expect(decisionRowClass()).not.toContain("mb-20");
  });
});
