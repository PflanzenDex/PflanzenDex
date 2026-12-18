// The finding type and the small value checks that the row rules and the source rules share (catalog-seed-format.md).

/** One finding about a row or a source: a rule name and the text the check shows. */
export interface Problem {
  readonly rule: string;
  readonly message: string;
}

export type Loose = Record<string, unknown>;

export const problem = (rule: string, message: string): Problem => ({ rule, message });

export const isRecord = (v: unknown): v is Loose =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const sameKeys = (o: Loose, keys: readonly string[]): boolean =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

export const isText = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length >= 1 && v.length <= max && v === v.trim();

export const isTextList = (v: unknown, max: number): v is string[] =>
  Array.isArray(v) && v.every((x) => isText(x, max));
