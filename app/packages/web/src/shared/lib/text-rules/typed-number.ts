/**
 * A number as the keeper types it and reads it (SG-FMT-02, owner decision Q-124): a comma is the decimal separator and
 * points group thousands. Fields and their rules read a text through these functions, so none reads it differently.
 */

const DIGITS = /^\d*$/;
const GROUP_HEAD = /^[1-9]\d{0,2}$/;
const unsigned = (text: string): string => text.replace(/^[+-]/, "");
const isDigits = (text: string): boolean => DIGITS.test(text);

/** Points are thousands separators only where three digits follow each of them ("1.500", "1.234,5"). */
function isGrouped(text: string): boolean {
  const [whole = "", decimals = "", ...more] = unsigned(text).split(",");
  const [head = "", ...groups] = whole.split(".");
  return (
    more.length === 0 &&
    GROUP_HEAD.test(head) &&
    groups.length > 0 &&
    groups.every((group) => group.length === 3 && isDigits(group)) &&
    isDigits(decimals)
  );
}

/** Without grouping the one separator, comma or point, starts the decimals ("1,5", "1.5"). */
function isPlain(text: string): boolean {
  const [whole = "", decimals = "", ...more] = unsigned(text).split(/[.,]/);
  return more.length === 0 && isDigits(whole) && isDigits(decimals) && whole + decimals !== "";
}

/** The typed text without its grouping points; any other text stays as it is. */
export function ungroupNumber(text: string): string {
  const typed = text.trim();
  return isGrouped(typed) ? typed.replaceAll(".", "") : text;
}

/** The number a text means; `NaN` for a text that is none. */
export function parseNumber(text: string): number {
  const typed = ungroupNumber(text.trim());
  return isPlain(typed) ? Number(typed.replace(",", ".")) : Number.NaN;
}

/**
 * The same for a field of whole numbers: digits, grouped or not. A decimal is no number here, so "15.00" is never
 * taken for 15.
 */
export function parseWhole(text: string): number {
  const typed = ungroupNumber(text.trim());
  return typed !== "" && isDigits(typed) ? Number(typed) : Number.NaN;
}

/**
 * The text after an edit of a grouped number: the points that stood there before are gone, what was typed stays, so a
 * half-deleted group ("15.00" of "15.000") is not read as 15.
 */
export function editGrouped(before: string, after: string): string {
  if (!isGrouped(before.trim())) return after;
  const short = Math.min(before.length, after.length);
  let head = 0;
  while (head < short && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < short - head && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  const end = after.length - tail;
  const strip = (text: string) => text.replaceAll(".", "");
  return strip(after.slice(0, head)) + after.slice(head, end) + strip(after.slice(end));
}

const GROUPING = new Intl.NumberFormat("de-DE");

/**
 * The text of a number field once it is left: thousands grouped, the decimals as typed ("1.234,50"); a smaller number or
 * other text stays unchanged.
 */
export function groupNumber(text: string): string {
  // `NaN` is not at least 1000, so a text that is no number stays.
  if (!(Math.abs(parseNumber(text)) >= 1000)) return text;
  const typed = ungroupNumber(text.trim());
  const at = typed.search(/[.,]/);
  const whole = at < 0 ? typed : typed.slice(0, at);
  const decimals = at < 0 ? "" : `,${typed.slice(at + 1)}`;
  // Read as an integer, so a leading zero goes: "001.500" would be read as a decimal.
  return GROUPING.format(BigInt(whole)) + decimals;
}
