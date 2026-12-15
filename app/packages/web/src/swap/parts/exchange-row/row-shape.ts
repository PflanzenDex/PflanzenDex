/**
 * What a flat exchange row holds (US-QS-32, #2050, SG-LIST-03): the numbers of its picture boxes, titles, meta lines and
 * trailing elements. The tests of the four lists use it, so "one title, one meta line, at most one trailing element" is one rule.
 */
export type RowShape = {
  pictures: number;
  titles: number;
  metas: number;
  /** A trailing value or badge and the chevron count together: the value takes the place of the chevron (SG-LIST-03). */
  trailing: number;
};

export function rowShape(row: Element): RowShape {
  return {
    pictures: row.querySelectorAll('span[class*="size-[56px]"]').length,
    titles: row.querySelectorAll("[data-row-name]").length,
    metas: row.querySelectorAll("[data-row-meta]").length,
    trailing:
      row.querySelectorAll('span[class*="ml-auto"]').length +
      row.querySelectorAll('svg[class*="size-[16px]"]').length,
  };
}

/** The shape every exchange row has: a picture box, one title, one meta line and one trailing element (the value or the chevron). */
export const FLAT_ROW: RowShape = { pictures: 1, titles: 1, metas: 1, trailing: 1 };
