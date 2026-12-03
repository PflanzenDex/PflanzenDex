// The faulty rows of an import as a file again (US-BES-18, issue 1948): the header of the original file and the original
// cells of the given lines, so the keeper corrects them and imports the file again. Pure text, no I/O (AB-1).
import { detectSeparator, splitRecords } from "./records";

const BYTE_ORDER_MARK = "\uFEFF";

/** A cell in quotes, a quote inside it doubled (RFC 4180): the separator and line breaks in a cell stay in the cell. */
const quoted = (cell: string): string => `"${cell.replaceAll('"', '""')}"`;

/**
 * The text of `csv` reduced to its header and the records that start on one of `lines` (the lines the preview names), in
 * file order. Every cell is quoted and the separator of the original stays, so the answer reads back as the same rows. A
 * text without a readable header gives an empty file.
 */
export function faultyRowsCsv(csv: string, lines: readonly number[]): string {
  const text = csv.startsWith(BYTE_ORDER_MARK) ? csv.slice(BYTE_ORDER_MARK.length) : csv;
  const separator = detectSeparator(text);
  const [header, ...data] = splitRecords(text, separator) ?? [];
  if (!header) return "";
  const wanted = new Set(lines);
  const records = [header, ...data.filter((record) => wanted.has(record.line))];
  return records.map((record) => record.cells.map(quoted).join(separator)).join("\n");
}
