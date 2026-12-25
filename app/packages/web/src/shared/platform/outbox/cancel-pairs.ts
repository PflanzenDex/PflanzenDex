// An undo of a write that still waits and was never tried needs no server (US-QS-30): both leave the buffer and nothing is
// sent. An undo of a write that was tried waits behind it, and the server's rule answers it like any other write.
import type { BufferedRequest } from "@/shared/data/api";
import { list, type Stored } from "./store";

type Body = { specimenIds?: readonly string[]; date?: string };
const bodyOf = (request: BufferedRequest) => (request.body ?? {}) as Body;

const sameIds = (a: readonly string[] = [], b: readonly string[] = []) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** The waiting write that `undo` takes back completely, or `undefined`. */
function takesBack(undo: BufferedRequest, entry: Stored): boolean {
  const target = entry.request.url;
  if (undo.url.endsWith("/watering/unwater"))
    return (
      target === undo.url.slice(0, -"/unwater".length) &&
      sameIds(bodyOf(entry.request).specimenIds, bodyOf(undo).specimenIds) &&
      (entry.date ?? bodyOf(entry.request).date) === bodyOf(undo).date
    );
  if (undo.url.endsWith("/reopen")) return target === undo.url.replace(/\/reopen$/, "/complete");
  return false;
}

export const waitingPartner = (sub: string, undo: BufferedRequest): Stored | undefined =>
  list(sub).find((e) => !e.attempted && !e.refused && takesBack(undo, e));
