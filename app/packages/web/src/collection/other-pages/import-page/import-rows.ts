// The rows of the CSV import as the page shows them (US-BES-18, issue 1948): the German text of a reason with the cell it
// names, the faulty rows first, and the account of every row of the file after the write. Pure, no I/O.
import type { ConfirmResult, PreviewRow } from "@pflanzendex/core";
import { errorText } from "@/shared/lib/error-text";

/** What a text needs of a reason: its code and the cell it quotes (the preview's reason, or a refusal's code alone). */
interface ReasonLike {
  readonly code: string;
  readonly value?: string | undefined;
}

/** A sentence ends at a full stop and a space: "TT.MM.JJJJ" and "2.000" hold dots that end nothing. */
const SENTENCE_END = ". ";

/**
 * The German text of a reason. A row text says a fact and then what to do ("Art „{value}“ steht nicht im Katalog.
 * Berichtige den Namen in der Datei."): `full` is both sentences, `fact` the first one alone. The text is cut first and
 * `{value}` filled after, so a full stop or a brace in the cell never moves the cut or the fill.
 */
export function reasonText(reason: ReasonLike, part: "full" | "fact" = "full"): string {
  const template = errorText(reason.code);
  const end = template.indexOf(SENTENCE_END);
  const text = part === "fact" && end >= 0 ? template.slice(0, end + 1) : template;
  return text.replace(/\{value\}/g, () => reason.value ?? "");
}

/** The facts of all reasons of a row in one line (the result lists the fact only). */
export const factsText = (reasons: readonly ReasonLike[]): string =>
  reasons.map((reason) => reasonText(reason, "fact")).join(" ");

/** The faulty rows first, each group in file order (SG-STATE-03: what needs the keeper comes first). */
export function faultyFirst(rows: readonly PreviewRow[]): PreviewRow[] {
  return [
    ...rows.filter((row) => row.state === "flagged"),
    ...rows.filter((row) => row.state !== "flagged"),
  ];
}

/** One line of the result: a faulty row with its fact, a row that was created, a row that was there already. */
export type Outcome =
  | { readonly kind: "faulty"; readonly line: number; readonly fact: string }
  | { readonly kind: "created"; readonly line: number; readonly name: string }
  | { readonly kind: "already"; readonly line: number };

export interface Summary {
  /** Every row of the file is in one of the four counts, in the words of the preview. */
  readonly counts: {
    readonly created: number;
    readonly alreadyThere: number;
    readonly skipped: number;
    readonly faulty: number;
  };
  /** The faulty rows by line, then the rows the import wrote or found there in file order. */
  readonly outcomes: readonly Outcome[];
}

const byLine = (a: Outcome, b: Outcome): number => a.line - b.line;

/**
 * The result of an import over the rows of its preview (P-10): a row the preview called already there or skipped is
 * counted as such; a row the preview called faulty and a row the write refused are both faulty; a ready row the server
 * found there at the write is already there. Nothing of the file is left out of the counts.
 */
export function summaryOf(rows: readonly PreviewRow[], result: ConfirmResult): Summary {
  const inState = (state: PreviewRow["state"]) => rows.filter((row) => row.state === state);
  const faulty: Outcome[] = [
    ...inState("flagged").map((row): Outcome => ({
      kind: "faulty",
      line: row.line,
      fact: factsText(row.reasons),
    })),
    ...result.refused.map((r): Outcome => ({
      kind: "faulty",
      line: r.line,
      fact: reasonText(r, "fact"),
    })),
  ].sort(byLine);
  const written: Outcome[] = [
    ...result.created.map((c): Outcome => ({ kind: "created", line: c.line, name: c.name })),
    ...result.skipped.map((s): Outcome => ({ kind: "already", line: s.line })),
  ].sort(byLine);
  return {
    counts: {
      created: result.created.length,
      alreadyThere: inState("already_there").length + result.skipped.length,
      skipped: inState("skipped").length,
      faulty: faulty.length,
    },
    outcomes: [...faulty, ...written],
  };
}
