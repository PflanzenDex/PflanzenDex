import { call, useRequest, type Response } from "../../../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import type { UnlockEntry } from "../../../unlock/model/unlock-api";
import table from "../function-overview.de.json";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/** The counts come from the reads the areas already have; no read is added (owner decision 2026-12-17, P-08). */
const listCount = async (url: string, key: string, tk: string): Promise<Response<number>> => {
  const r = await call<Record<string, readonly unknown[]>>(fetch, url, tk);
  if (!r.ok) return r;
  return { ok: true, value: r.value[key]?.length ?? 0 };
};

const wishCount = async (api: string, tk: string): Promise<Response<number>> => {
  const parts = await Promise.all([
    listCount(`${api}/wishes/candidates`, "candidates", tk),
    listCount(`${api}/wishes/bought`, "bought", tk),
    listCount(`${api}/wishes/discarded`, "discarded", tk),
  ]);
  let total = 0;
  for (const part of parts) {
    if (!part.ok) return part;
    total += part.value;
  }
  return { ok: true, value: total };
};

/** The functions whose kept data is named by a count from an existing read; the rest have a fixed line or none (P-08). */
const COUNTED = ["wishlist", "equipment", "friends"] as const;
type Counted = (typeof COUNTED)[number];

const isCounted = (id: string): id is Counted => (COUNTED as readonly string[]).includes(id);

/** Fixed lines of the functions that keep no counted facts of their own (US-ONB-09, owner decision 2026-12-17). */
const FIXED: Readonly<Record<string, string>> = {
  discover: t("kept.discover"),
  care_rhythm: t("kept.achievements"),
  anniversaries: t("kept.achievements"),
  year_in_review: t("kept.achievements"),
};

/** The line of a counted function: a count of one or more; zero or an unknown count keeps no line (P-08). */
const COUNTED_LINES: Record<Counted, { one: string; many: (n: number) => string }> = {
  wishlist: { one: t("kept.wishesOne"), many: (n) => t("kept.wishes", { n }) },
  equipment: { one: t("kept.devicesOne"), many: (n) => t("kept.devices", { n }) },
  friends: { one: t("kept.friendsOne"), many: (n) => t("kept.friends", { n }) },
};
const countedLine = (id: Counted, n: number | undefined): string | null => {
  if (n === undefined || n < 1) return null;
  return n === 1 ? COUNTED_LINES[id].one : COUNTED_LINES[id].many(n);
};

/**
 * The line "what stays" of a function the keeper switched off, as a map from the function id (US-ONB-09, P-12, F-0386). The counts
 * come from the reads the areas already have and are read only while their switch is off; a read that fails or answers none
 * leaves the row without the line (the sentence of the layer still says the data stays, P-08, P-10).
 */
export function useKeptLines(
  api: string,
  token: Token,
  entries: readonly UnlockEntry[],
): ReadonlyMap<string, string> {
  const off = (id: Counted) => entries.some((e) => e.id === id && e.state === "keeper_off");
  const wishes = useRequest({
    queryKey: ["onboarding", "kept", "wishlist"],
    token,
    load: (tk) => wishCount(api, tk),
    enabled: off("wishlist"),
  });
  const devices = useRequest({
    queryKey: ["onboarding", "kept", "equipment"],
    token,
    load: (tk) => listCount(`${api}/equipment`, "equipment", tk),
    enabled: off("equipment"),
  });
  const friends = useRequest({
    queryKey: ["onboarding", "kept", "friends"],
    token,
    load: (tk) => listCount(`${api}/friends`, "friends", tk),
    enabled: off("friends"),
  });
  const counts: Record<Counted, number | undefined> = {
    wishlist: wishes.value,
    equipment: devices.value,
    friends: friends.value,
  };
  const lines = new Map<string, string>();
  for (const e of entries) {
    if (e.state !== "keeper_off") continue;
    const line = isCounted(e.id) ? countedLine(e.id, counts[e.id]) : (FIXED[e.id] ?? null);
    if (line !== null) lines.set(e.id, line);
  }
  return lines;
}
