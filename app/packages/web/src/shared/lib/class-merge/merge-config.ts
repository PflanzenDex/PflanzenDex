// Class-group table for `cn` (DS-31): the part of the tailwind-merge default config this app can use, copied
// verbatim. The default config alone is about 9 kB gzip of the initial JavaScript (QG-U6); this subset needs less
// than half of that. A Tailwind class outside the table is not merged (kept as written) until its group is copied
// here from the tailwind-merge default config; class-merge.test.ts fails for every class in `src` that the
// default config would merge but this table does not.
import type { Config } from "tailwind-merge";
import { GROUPS_1 } from "./groups/groups-1";
import { GROUPS_2 } from "./groups/groups-2";
import { GROUPS_3 } from "./groups/groups-3";
import { isAny, isAnyNonArbitrary, isNumber, isTshirtSize } from "./merge-scales";

export const MERGE_CONFIG: Config<string, string> = {
  cacheSize: 500,
  theme: {
    animate: ["spin", "ping", "pulse", "bounce"],
    aspect: ["video"],
    breakpoint: [isTshirtSize],
    color: [isAny],
    container: [isTshirtSize],
    ease: ["in", "out", "in-out"],
    font: [isAnyNonArbitrary],
    "font-weight": [
      "thin",
      "extralight",
      "light",
      "normal",
      "medium",
      "semibold",
      "bold",
      "extrabold",
      "black",
    ],
    leading: ["none", "tight", "snug", "normal", "relaxed", "loose"],
    // "pill", "control" and "tile" are the app's own radius tokens (SG-SHAPE-01, SG-SHAPE-02): a caller's `rounded-xl`, or the `rounded-tile`
    // of a tile on a button of size `sm`, must replace them (issue 2653, F-0022).
    radius: [isTshirtSize, "pill", "control", "tile"],
    shadow: [isTshirtSize],
    spacing: ["px", isNumber],
    text: [isTshirtSize],
    tracking: ["tighter", "tight", "normal", "wide", "wider", "widest"],
  },
  classGroups: { ...GROUPS_1, ...GROUPS_2, ...GROUPS_3 },
  conflictingClassGroups: {
    touch: ["touch-x", "touch-y", "touch-pz"],
    "touch-x": ["touch"],
    "touch-y": ["touch"],
    "touch-pz": ["touch"],
    overscroll: ["overscroll-x", "overscroll-y"],
    flex: ["basis", "grow", "shrink"],
    overflow: ["overflow-x", "overflow-y"],
    inset: ["inset-x", "inset-y", "top", "right", "bottom", "left"],
    "inset-x": ["right", "left"],
    "inset-y": ["top", "bottom"],
    gap: ["gap-x", "gap-y"],
    p: ["px", "py", "pt", "pr", "pb", "pl"],
    px: ["pr", "pl"],
    py: ["pt", "pb"],
    m: ["mx", "my", "mt", "mr", "mb", "ml"],
    mx: ["mr", "ml"],
    my: ["mt", "mb"],
    size: ["w", "h"],
    "font-size": ["leading"],
    "border-w": [
      "border-w-x",
      "border-w-y",
      "border-w-t",
      "border-w-r",
      "border-w-b",
      "border-w-l",
    ],
    "border-w-x": ["border-w-r", "border-w-l"],
    "border-w-y": ["border-w-t", "border-w-b"],
    "border-color": [
      "border-color-x",
      "border-color-y",
      "border-color-t",
      "border-color-r",
      "border-color-b",
      "border-color-l",
    ],
    "border-color-x": ["border-color-r", "border-color-l"],
    "border-color-y": ["border-color-t", "border-color-b"],
  },
  conflictingClassGroupModifiers: { "font-size": ["leading"] },
  orderSensitiveModifiers: [
    "*",
    "**",
    "after",
    "backdrop",
    "before",
    "details-content",
    "file",
    "first-letter",
    "first-line",
    "marker",
    "placeholder",
    "selection",
  ],
};
