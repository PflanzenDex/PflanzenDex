// What the layout parts share (US-QS-15, SG-SHAPE-07, issue 3121). A part renders one of a closed set of elements, never a
// free element, and takes no distance and no class. A page that needs another arrangement asks for a named variant.

/** The elements a layout part may be; each part names its own subset. */
export type PartElement = "div" | "span" | "ul" | "ol";

/** A list loses the margin, the padding and the markers of the browser: the part alone sets its distances. */
export function listReset(as: string | undefined): string | false {
  return (as === "ul" || as === "ol") && "m-0 list-none p-0";
}

/** The place of the parts of a column across the column. */
export const COLUMN_ALIGN = { start: "items-start", center: "items-center" } as const;

/** Where the parts of a row stand along the row: `split` sets the first and the last at the two ends. */
export const ROW_JUSTIFY = {
  split: "justify-between",
  center: "justify-center",
  end: "justify-end",
} as const;

/** How the parts of a row stand beside each other; without a name their middles are level. */
const ROW_ALIGN = { top: "items-start", baseline: "items-baseline", bottom: "items-end" } as const;

export type RowPlace = {
  justify?: keyof typeof ROW_JUSTIFY;
  align?: keyof typeof ROW_ALIGN;
};

export function rowAlign(align: RowPlace["align"]): string {
  return align ? ROW_ALIGN[align] : "items-center";
}
