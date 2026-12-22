import { describe, expect, it } from "vitest";
import {
  announcement,
  dragFrame,
  nearestDetent,
  releaseOf,
  sheetHeights,
  sheetKind,
  trimmedEdge,
  type Measure,
} from "./sheet.detents";

// US-QS-15, sheet and layer heights (owner decision 4 of 2026-11-21, issue 2412; owner answers 2026-11-21, issue 2415;
// owner decisions of 2026-12-22, issue 3074: the opening height is up to 3/4 of the visible window).

/** A window of 640 px with no status bar inset: half is 320 px, the opening height at most 480 px, full is 640 px. */
const heights = sheetHeights(640, 0);

/** The measure of a sheet: 24 px root font size is not needed, so 16 px; the header is 90 px high. */
const measure = (over: Partial<Measure> = {}): Measure => ({
  height: 200,
  overflow: 0,
  chrome: 90,
  rem: 16,
  ...over,
});

describe("US-QS-15 · sheet heights", () => {
  it("US-QS-15 the opening height is at most 3/4 of the visible window height, full is the visible height minus the status bar", () => {
    expect(sheetHeights(640, 0)).toEqual({ half: 320, partial: 480, full: 640 });
    expect(sheetHeights(844, 47)).toEqual({ half: 422, partial: 633, full: 797 });
  });

  it("US-QS-15 a status bar that covers more than a quarter leaves no opening height above full height", () => {
    expect(sheetHeights(100, 40)).toEqual({ half: 50, partial: 60, full: 60 });
  });

  it("US-QS-15 a window of zero height gives no negative height", () => {
    expect(sheetHeights(0, 47)).toEqual({ half: 0, partial: 0, full: 0 });
  });
});

describe("US-QS-15 · fitting height, opening height and full height", () => {
  it("US-QS-15 a sheet whose content fits within 3/4 of the window opens at the height of its content (fit)", () => {
    expect(sheetKind(measure({ height: 250 }), heights)).toBe("fit");
    expect(sheetKind(measure({ height: 450 }), heights)).toBe("fit");
  });

  it("US-QS-15 a sheet whose content is longer than 3/4 of the window has two heights", () => {
    // The sheet stops at 3/4 (480 px) and its content overflows by 400 px: it is 880 px long in all.
    expect(sheetKind(measure({ height: 480, overflow: 400 }), heights)).toBe("two");
  });

  it("US-QS-15 a content that is only a pixel longer than 3/4 stays at its fitting height (no flicker at the border)", () => {
    expect(sheetKind(measure({ height: 480, overflow: 1 }), heights)).toBe("fit");
  });

  it("US-QS-15 a sheet at its opening height whose content has become shorter falls back to its fitting height", () => {
    expect(sheetKind(measure({ height: 450, overflow: 0 }), heights)).toBe("fit");
  });

  it("US-QS-15 a sheet at full height stays a sheet with two heights while it shows no overflow", () => {
    expect(sheetKind(measure({ height: 640, overflow: 0 }), heights)).toBe("two");
  });

  it("US-QS-15 at 200 % text, when title and actions do not fit within the opening height, the sheet opens at full height", () => {
    // 200 % text: the root font size is 32 px, the header is 300 px high: 300 + 6 rem (192 px) is more than the 480 px.
    expect(sheetKind(measure({ height: 480, overflow: 400, chrome: 300, rem: 32 }), heights)).toBe(
      "full",
    );
  });

  it("US-QS-15 at 200 % text a sheet whose whole content still fits within 3/4 stays at its fitting height", () => {
    expect(sheetKind(measure({ height: 470, chrome: 300, rem: 32 }), heights)).toBe("fit");
  });

  it("US-QS-15 a sheet that opens at full height has two heights although its content fits within 3/4 (forms)", () => {
    expect(sheetKind(measure({ height: 250 }), heights, true)).toBe("two");
    expect(sheetKind(measure({ height: 640, overflow: 0 }), heights, true)).toBe("two");
  });

  it("US-QS-15 a sheet that opens at full height still has one height only at 200 % text when title and actions do not fit", () => {
    expect(sheetKind(measure({ height: 640, chrome: 300, rem: 32 }), heights, true)).toBe("full");
  });
});

describe("US-QS-15 · SG-SHEET-02 the lower edge of the opening height never ends inside a control", () => {
  /** A control from `top` to `top + height` px of the content. */
  const at = (top: number, height = 44) => ({ top, bottom: top + height });

  it("US-QS-15 the edge stays where no control lies across it and the last one in view has 16 px below it", () => {
    expect(trimmedEdge([at(100), at(200), at(500)], 420, 200)).toBe(420);
  });

  it("US-QS-15 a control across the edge is pushed out of view: the edge moves up to its top", () => {
    expect(trimmedEdge([at(100), at(400)], 420, 200)).toBe(400);
  });

  it("US-QS-15 a control whole in view with less than 16 px below it is pushed out of view too", () => {
    expect(trimmedEdge([at(100), at(400)], 450, 200)).toBe(400);
  });

  it("US-QS-15 the edge moves on until the control above it has its 16 px", () => {
    // The first move ends at 400, where the control from 340 to 384 has 16 px below it.
    expect(trimmedEdge([at(340), at(400)], 420, 200)).toBe(400);
    // Here it has 6 px only: the edge moves on to 350, over that control too.
    expect(trimmedEdge([at(350), at(400)], 420, 200)).toBe(350);
  });

  it("US-QS-15 rows that touch each other have no 16 px between them: the edge falls between two rows", () => {
    const rows = Array.from({ length: 20 }, (_, i) => at(i * 48, 48));
    expect(trimmedEdge(rows, 420, 200)).toBe(384);
  });

  it("US-QS-15 when no edge above the lowest height is free of controls, the edge stays", () => {
    expect(trimmedEdge([{ top: 100, bottom: 600 }], 420, 200)).toBe(420);
  });
});

describe("US-QS-15 · a drag between the opening height and full height", () => {
  it("US-QS-15 the middle between the opening height and full height goes to full height", () => {
    expect(nearestDetent(560, heights)).toBe("full");
    expect(nearestDetent(559, heights)).toBe("partial");
  });

  it("US-QS-15 a drag between the opening height and full changes the height of the sheet only", () => {
    expect(dragFrame(450, { lowest: 320, highest: 640 })).toEqual({ height: 450, offset: 0 });
  });

  it("US-QS-15 a drag above full height stops at full height", () => {
    expect(dragFrame(900, { lowest: 320, highest: 640 })).toEqual({ height: 640, offset: 0 });
  });

  it("US-QS-15 a drag below the lowest height keeps it and moves the sheet down", () => {
    expect(dragFrame(250, { lowest: 320, highest: 640 })).toEqual({ height: 320, offset: 70 });
  });

  it("US-QS-15 dragging a sheet at its opening height far down past it closes it", () => {
    const frame = dragFrame(320, { lowest: 480, highest: 640 });
    expect(releaseOf(frame, heights, "two", 480)).toEqual({ close: true, detent: null });
  });

  it("US-QS-15 a drag that ends only a little below the opening height brings the sheet back to it", () => {
    const frame = dragFrame(450, { lowest: 480, highest: 640 });
    expect(releaseOf(frame, heights, "two", 480)).toEqual({ close: false, detent: "partial" });
  });

  it("US-QS-15 a release between the heights names the nearer height", () => {
    const frame = dragFrame(600, { lowest: 480, highest: 640 });
    expect(releaseOf(frame, heights, "two", 480)).toEqual({ close: false, detent: "full" });
  });

  it("US-QS-15 a sheet with one height (fit or full) has no height to snap to; a long drag down closes it", () => {
    const far = dragFrame(100, { lowest: 300, highest: 300 });
    expect(releaseOf(far, heights, "fit", 300)).toEqual({ close: true, detent: null });
    const near = dragFrame(280, { lowest: 300, highest: 300 });
    expect(releaseOf(near, heights, "fit", 300)).toEqual({ close: false, detent: null });
  });
});

describe("US-QS-15 · announcement of a change of height", () => {
  it("US-QS-15 names the sheet title and the new height ('Details, Vollbild')", () => {
    expect(announcement("Details", "full")).toBe("Details, Vollbild");
    expect(announcement("Details", "partial")).toBe("Details, Teilhöhe");
  });
});
