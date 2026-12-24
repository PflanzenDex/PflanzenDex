import { useState } from "react";
import type { ApiError } from "../../../../shared/data";

/**
 * A refusal belongs to the place it happened in, a page or a layer above it: it is gone for good when the keeper leaves that
 * page or layer, so it never stands in a later sheet, on another page or when the same one is opened again (F-0160, P-10).
 * A new refusal is told by `failures`, not by the error object: a repeated refusal can be the same object. A refusal born in
 * the layer `from` is the one of its write that runs while that layer closes (the wish marked bought after the saved device,
 * US-EQU-08): it moves to the place the keeper lands on and is gone from there on like any other.
 */
export function useRefusalOf(
  error: ApiError | null,
  failures: number,
  place: string,
  from?: string,
) {
  const [born, setBorn] = useState({ failures, place, gone: false });
  if (born.failures !== failures) setBorn({ failures, place, gone: false });
  else if (!born.gone && born.place !== place)
    setBorn(
      from !== undefined && born.place.endsWith(`?${from}`)
        ? { ...born, place }
        : { ...born, gone: true },
    );
  return born.failures === failures && !born.gone ? error : null;
}
