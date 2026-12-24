import { type Box, type Check, MOVE_TOLERANCE_PX, px } from "./check";

// The placement checks of the device check (issue 3008): where a control stands against the visible window and against
// another control. Pure, like check.ts: the browser reads the boxes (check.page.ts), this file decides.

/** The window a check judges a control against: its size in CSS pixels (a shrunk window is the on-screen keyboard, issue 3008). */
export interface View {
  width: number;
  height: number;
}

/** A control stands in the visible window: it is shown and its box lies inside the window (the keyboard takes the lower part). */
export function inViewCheck(name: string, box: Box | null | undefined, view: View): Check {
  const inside =
    box !== null &&
    box !== undefined &&
    box.x >= -MOVE_TOLERANCE_PX &&
    box.y >= -MOVE_TOLERANCE_PX &&
    box.x + box.width <= view.width + MOVE_TOLERANCE_PX &&
    box.y + box.height <= view.height + MOVE_TOLERANCE_PX;
  return {
    name,
    ok: inside,
    measured: box
      ? `${px(box.y)} to ${px(box.y + box.height)} of a ${px(view.height)} window`
      : "not shown",
    ...(inside
      ? {}
      : {
          detail: box
            ? "the control lies under the on-screen keyboard, outside the visible window"
            : "the control is not shown",
        }),
  };
}

/** The upper control ends above the lower one starts: a note under a title does not cover it (no overlap, issue 3008). */
export function aboveCheck(
  name: string,
  upper: Box | null | undefined,
  lower: Box | null | undefined,
): Check {
  if (!upper || !lower)
    return { name, ok: false, measured: "not shown", detail: "one of the two is not shown" };
  const ok = upper.y + upper.height <= lower.y + MOVE_TOLERANCE_PX;
  return {
    name,
    ok,
    measured: `upper ends at ${px(upper.y + upper.height)}, lower starts at ${px(lower.y)}`,
    ...(ok ? {} : { detail: "the upper control reaches into the lower one" }),
  };
}

/** Two controls do not overlap in both directions: the one sits beside or beyond the other (issue 3008). */
export function apartCheck(
  name: string,
  a: Box | null | undefined,
  b: Box | null | undefined,
): Check {
  if (!a || !b)
    return { name, ok: false, measured: "not shown", detail: "one of the two is not shown" };
  const across = (p: number, q: number, len: number) => p < q + len - MOVE_TOLERANCE_PX;
  const overlapX = across(a.x, b.x, b.width) && across(b.x, a.x, a.width);
  const overlapY = across(a.y, b.y, b.height) && across(b.y, a.y, a.height);
  const ok = !(overlapX && overlapY);
  return {
    name,
    ok,
    measured: `${px(a.y)} and ${px(b.y)} from the top`,
    ...(ok ? {} : { detail: "the two controls cover each other" }),
  };
}
