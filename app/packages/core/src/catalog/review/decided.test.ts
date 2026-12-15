import { describe, expect, it } from "vitest";
import type { ReviewCase } from "../types";
import { InMemoryReview } from "../test-helpers";
import { catalogDecided, DECIDED_LIMIT } from "./decided";

// US-BES-10 "Entschieden" (owner decision Q-160): the decided species cases, newest decision first, for reviewers.
const keeper = "00000000-0000-4000-a000-000000000001";
const reviewer = "00000000-0000-4000-a000-000000000002";
const stranger = "00000000-0000-4000-a000-000000000003";

const caseRow = (
  i: number,
  status: ReviewCase["status"],
  extra: Partial<ReviewCase> = {},
): ReviewCase => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  creatorId: keeper,
  objectKind: "species",
  objectId: `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`,
  status,
  reason: null,
  reviewedBy: reviewer,
  createdAt: "2026-10-01T08:00:00Z",
  mergedInto: null,
  ...extra,
});

const storeWith = (rows: ReviewCase[]) => {
  const store = new InMemoryReview({ [reviewer]: ["reviewer"] });
  store.rows.push(...rows);
  return store;
};

describe("US-BES-10 Entschieden", () => {
  it("lists the approved, rejected and merged cases newest decision first and leaves the open ones out", async () => {
    const store = storeWith([
      caseRow(1, "reviewed"),
      caseRow(2, "rejected", { reason: "Quelle fehlt" }),
      caseRow(3, "merged", { mergedInto: "00000000-0000-4000-9000-000000000009" }),
      caseRow(4, "proposal"),
    ]);
    const r = await catalogDecided(store, reviewer);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.entries.map((e) => e.decision)).toEqual(["merged", "rejected", "approved"]);
    expect(r.value.entries[1]?.reason).toBe("Quelle fehlt");
    expect(r.value.entries[2]?.reason).toBeNull();
    expect(r.value.more).toBe(false);
  });

  it("US-BES-10 Entschieden privacy cut: an entry carries only the listed fields (P-05)", async () => {
    const store = storeWith([caseRow(1, "rejected", { reason: "Doppelt" })]);
    const r = await catalogDecided(store, reviewer);
    if (!r.ok) throw new Error("expected a list");
    expect(Object.keys(r.value.entries[0] ?? {}).sort()).toEqual([
      "decidedAt",
      "decision",
      "id",
      "latinName",
      "latinNameState",
      "mergedInto",
      "reason",
    ]);
  });

  it("US-BES-10 Q-160 a kept Latin name is known; a case whose name was not kept says so (latinNameState not_kept)", async () => {
    const store = storeWith([caseRow(1, "rejected", { reason: "Doppelt" })]);
    store.listDecided = async () => [
      {
        id: caseRow(1, "rejected").id,
        status: "rejected",
        reason: "Doppelt",
        decidedAt: "2026-10-01T08:00:00Z",
        latinName: "Aloe vera",
        mergedIntoLatinName: null,
      },
      {
        id: caseRow(2, "rejected").id,
        status: "rejected",
        reason: "Doppelt",
        decidedAt: "2026-10-01T08:00:00Z",
        latinName: null,
        mergedIntoLatinName: null,
      },
    ];
    const r = await catalogDecided(store, reviewer);
    if (!r.ok) throw new Error("expected a list");
    expect(r.value.entries.map((e) => [e.latinName, e.latinNameState])).toEqual([
      ["Aloe vera", "known"],
      [null, "not_kept"],
    ]);
  });

  it("US-BES-10 Entschieden: a keeper without a role is refused with access.denied", async () => {
    const store = storeWith([caseRow(1, "reviewed")]);
    const r = await catalogDecided(store, stranger);
    expect(r.ok ? null : r.error.code).toBe("access.denied");
  });

  it("US-BES-10 Entschieden: no signed-in account is refused with access.not_signed_in", async () => {
    const r = await catalogDecided(storeWith([]), null);
    expect(r.ok ? null : r.error.code).toBe("access.not_signed_in");
  });

  it("US-BES-10 Entschieden: an empty list is an empty list, not an error", async () => {
    const r = await catalogDecided(storeWith([]), reviewer);
    expect(r).toEqual({ ok: true, value: { entries: [], more: false } });
  });

  it("US-BES-10 Entschieden: more decided cases than the list shows set more (P-10)", async () => {
    const rows = Array.from({ length: DECIDED_LIMIT + 1 }, (_, i) => caseRow(i + 1, "reviewed"));
    const r = await catalogDecided(storeWith(rows), reviewer);
    if (!r.ok) throw new Error("expected a list");
    expect(r.value.entries).toHaveLength(DECIDED_LIMIT);
    expect(r.value.more).toBe(true);
  });
});
