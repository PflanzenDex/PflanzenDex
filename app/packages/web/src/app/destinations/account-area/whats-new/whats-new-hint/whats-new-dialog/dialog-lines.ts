import type { ParsedLine } from "../../news-lines.mjs";

/** The most lines the dialog shows (US-QS-27, owner decision): the rest is on the page. */
export const DIALOG_MAX = 3;

/**
 * The lines the dialog "Neu in PflanzenDéx" shows for a batch of unseen lines in display order, newest first (US-QS-27):
 * the features marked as highlights come first, in display order, at most three. When fewer than three are marked, the
 * newest features without a mark fill up to three, after the marked ones. A fix never shows here (a fix is marked nowhere
 * and is on the page), so a batch without a feature gives nothing and the dialog says so.
 */
export function dialogLines<T extends ParsedLine>(batch: readonly T[]): T[] {
  const features = batch.filter((line) => line.kind === "feature");
  const marked = features.filter((line) => line.highlight);
  const rest = features.filter((line) => !line.highlight);
  return [...marked, ...rest].slice(0, DIALOG_MAX);
}
