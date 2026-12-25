import type { Friend, SwapOverview, SwapSide } from "@pflanzendex/core";
import { call, type Response } from "../../shared/data";

type FetchFn = typeof fetch;

/** The swaps that still wait for someone: ending the friendship cancels them (US-SOZ-03, ADR 0012). */
const OPEN: readonly SwapSide["status"][] = ["requested", "accepted"];

/** The two names of the species of an open swap; both `null` where the keeper does not know it (P-08). */
export interface OpenSwapSpecies {
  readonly scientific: string | null;
  readonly german: string | null;
}

/**
 * The species of the open swaps with one friend, for the alert that ends the friendship (US-SOZ-03, US-QS-32, F-0261), by
 * both names, so the line can set a scientific name in italics (SG-TYPE-06). The module `swap` owns the swaps; this reads the same route as its
 * pages and the core type, and imports nothing of it (AB-15).
 *
 * The route does not name the other side's account (P-05, US-QG-05), only the display name stored at the request. So the
 * friend is found by that name, and only when no other friend has it: two friends with one name cannot be told apart, and a
 * wrong list in a question that ends something is worse than none (P-08). Then the list is empty, and so is it when the
 * friend has no name. A refused read is the refusal itself (P-10); the alert falls back to its short line.
 */
export async function loadOpenSwaps(
  api: string,
  token: string,
  friendId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly OpenSwapSpecies[]>> {
  const [friends, swaps] = await Promise.all([
    call<{ friends: readonly Friend[] }>(fetchFn, `${api}/friends`, token),
    call<SwapOverview>(fetchFn, `${api}/swaps`, token),
  ]);
  if (!friends.ok) return friends;
  if (!swaps.ok) return swaps;
  const name = friends.value.friends.find((f) => f.id === friendId)?.name;
  const unique = name != null && friends.value.friends.filter((f) => f.name === name).length === 1;
  if (!unique) return { ok: true, value: [] };
  return {
    ok: true,
    value: [...swaps.value.received, ...swaps.value.sent]
      .filter((s) => s.otherName === name && OPEN.includes(s.status))
      .map((s) => ({ scientific: s.speciesLatin, german: s.speciesGerman })),
  };
}
