/** Reads a nested value of a foreign answer without trusting its shape; anything missing is `undefined`. */
export function dig(data: unknown, ...path: readonly (string | number)[]): unknown {
  let node: unknown = data;
  for (const key of path) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string | number, unknown>)[key];
  }
  return node;
}
