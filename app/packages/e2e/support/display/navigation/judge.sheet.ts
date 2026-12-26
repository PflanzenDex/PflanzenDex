// The sheet rules of the navigation check (US-QS-32, issue 2748): one dialog at a time, a visible control that closes it, Escape that
// closes it, no way back in it, and the control that ends its task (SG-SHEET-01, SG-SHEET-02, SG-SHEET-03, SG-SHEET-04, SG-NAV-04,
// SG-NAV-05). Pure, no browser. A display tolerance: loosening it turns a red run green (US-QG-07). Used by judge.ts.
import type { Moves, PageFacts } from "./facts/facts.types";
import type { Finding, RegisterLayer, SheetEnd } from "./judge.types";

/** The names of the visible controls that close a sheet or answer an alert. */
export const CLOSERS: readonly string[] = ["Schließen", "Abbrechen"];

const idMatches = (id: string, sheet: string): boolean =>
  id.endsWith("*") ? sheet.startsWith(id.slice(0, -1)) : id === sheet;

/**
 * The end of the sheet `sheet` of a screen whose layer is rendered by `layerFile` (relative to `web/src`): the register entry of
 * that id in that file. A read layer is no entry: `null`, the static gate (`sheet-register`) holds it. An id that other files use
 * for other layers (`hints`) is judged by the file only: the check never guesses.
 */
export function sheetEndOf(
  layers: readonly RegisterLayer[],
  sheet: string,
  layerFile: string | undefined,
): SheetEnd | null {
  if (layerFile === undefined) return null;
  const entry = layers.find((l) => idMatches(l.id, sheet) && l.file.endsWith(`/${layerFile}`));
  return entry ? { cls: entry.class, endsWith: entry.endsWith } : null;
}

/**
 * The verb that ends the task of a form sheet stands in its bar (SG-SHEET-04): a button there that is no way out. A picker or a
 * filter ends with its control that closes it (`sheet-close`). The register names the verb of the last step ("Vorschlag sichern");
 * a sheet of steps shows "Weiter" first, so the name is for the message and not compared.
 */
function endFinding(title: string, bar: readonly string[], end: SheetEnd): string | null {
  if (end.cls === "pick" || end.cls === "filter") return null;
  if (bar.some((name) => !CLOSERS.includes(name))) return null;
  return `the ${end.cls} sheet "${title}" has no confirming verb in its bar, the register names "${end.endsWith}" (SG-SHEET-04, SG-SHEET-01)`;
}

/** The findings of the open sheets of a screen. `end` is the register's entry for the sheet in the address, or `null`. */
export function sheetFindings(page: PageFacts, moves: Moves, end: SheetEnd | null): Finding[] {
  const found: Finding[] = [];
  const { dialogs } = page;
  if (dialogs.length > 1)
    found.push({
      rule: "sheet-one",
      message: `${dialogs.length} dialogs are open at once: "${dialogs.map((d) => d.title).join('", "')}" (SG-SHEET-01, SG-SHEET-03)`,
    });
  for (const d of dialogs) {
    if (!d.buttons.some((name) => CLOSERS.includes(name)))
      found.push({
        rule: "sheet-close",
        message: `the sheet "${d.title}" has no control that closes it (SG-SHEET-02)`,
      });
    const way = d.back[0];
    if (way !== undefined)
      found.push({
        rule: "sheet-chevron",
        message: `the sheet "${d.title}" shows the back control "${way}": a sheet closes, it never goes back (SG-NAV-04, SG-NAV-05)`,
      });
  }
  if (moves.escape && moves.escape.open > 0)
    found.push({
      rule: "sheet-escape",
      message: `Escape leaves ${moves.escape.open} dialog(s) open (SG-SHEET-02)`,
    });
  const top = dialogs[dialogs.length - 1];
  if (end && top && top.role !== "alertdialog") {
    const missing = endFinding(top.title, top.bar, end);
    if (missing) found.push({ rule: "sheet-confirm", message: missing });
  }
  return found;
}
