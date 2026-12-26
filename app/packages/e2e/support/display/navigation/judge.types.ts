// The types of the navigation judgement (US-QS-32, issue 2748): the rules, a finding, and what the sheet register says about a
// sheet. Types and the list of rules only; the rules themselves are in judge.ts and judge.sheet.ts.
import type { Tab } from "../one-screen/register.types";

/** The rules of the check; a finding and an entry of navigation-baseline.json name one of them. */
export type Rule =
  | "tab-stack"
  | "back-parity"
  | "empty-address"
  | "sheet-one"
  | "sheet-close"
  | "sheet-escape"
  | "sheet-confirm"
  | "sheet-chevron";

export const RULES: readonly Rule[] = [
  "tab-stack",
  "back-parity",
  "empty-address",
  "sheet-one",
  "sheet-close",
  "sheet-escape",
  "sheet-confirm",
  "sheet-chevron",
];

/** One violation: its rule and what the keeper sees, with the SG rule or the finding it breaks. */
export interface Finding {
  rule: Rule;
  message: string;
}

/** The classes of a task sheet in the sheet register (`app/config/gates/sheet-register.json`, US-QS-32). */
export type SheetClass = "fill-in" | "pick" | "filter" | "confirm";

/** How a task sheet ends: its class and the German name of the control that ends it, as the register states it. */
export interface SheetEnd {
  cls: SheetClass;
  endsWith: string;
}

/** One entry of the register's `layers`: the id of the sheet (`*` ends a family), the file that renders it and its end. */
export interface RegisterLayer {
  id: string;
  file: string;
  class: SheetClass;
  endsWith: string;
}

/** What the register of screens says about a screen (`tab` and `parent` of screens.json), and the end of its sheet. */
export interface Subject {
  id: string;
  tab: Tab | null;
  parent: string | null;
  end?: SheetEnd | null;
}
