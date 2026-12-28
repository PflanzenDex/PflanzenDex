// Reads parts of a foreign JSON answer without trusting its shape (TE-12); anything else is empty or `undefined`.
export type Rec = Record<string, unknown>;

export const rec = (v: unknown): Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : {};
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
