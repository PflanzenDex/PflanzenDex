import type { ApiError } from "../../api";

/**
 * What the server saved under the key of a write whose key came back with another body (US-QS-03): `error.data.saved`, in
 * the shape of the answer the write would have got. `undefined` when the error carries none. The caller checks the shape
 * of what it needs; this function never trusts it.
 */
export function savedOf(error: ApiError): unknown {
  const data: unknown = error.data;
  if (data === null || typeof data !== "object" || !("saved" in data)) return undefined;
  return data.saved ?? undefined;
}
