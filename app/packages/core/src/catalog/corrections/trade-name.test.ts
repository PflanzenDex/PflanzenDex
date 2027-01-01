import { beforeEach, describe, expect, it } from "vitest";
import { execute, type Operation } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { InMemoryReview } from "../test-helpers";
import {
  catalogCorrect,
  catalogCorrectionAccept,
  catalogCorrectionReject,
  catalogCorrections,
  catalogFieldHistory,
  catalogFieldRevert,
  myCorrections,
} from "./index";
import type {
  Correction,
  CorrectionEntry,
  CorrectionStore,
  FieldVersion,
  OpenCorrection,
  ProposalField,
  Vote,
  VoteOutcome,
} from "./types";

// US-VAR-01 (issue 3440): a keeper proposes a trade name for an approved cultivar entry. The fake store keeps the names
// of every entry as folded names, like the database does; the database tests prove the real functions.
const CULTIVAR = "6f1c2f0e-4b8a-4c52-9d51-0a3f6f2c7e21";
const PLAIN = "6f1c2f0e-4b8a-4c52-9d51-0a3f6f2c7e22";
const OTHER = "6f1c2f0e-4b8a-4c52-9d51-0a3f6f2c7e23";

interface Entry {
  latinName: string;
  cultivar: string | null;
  names: Set<string>;
}

class TradeStore implements CorrectionStore {
  entries = new Map<string, Entry>([
    [
      CULTIVAR,
      { latinName: "Monstera deliciosa", cultivar: "Albo", names: new Set(["monstera deliciosa"]) },
    ],
    [PLAIN, { latinName: "Aloe vera", cultivar: null, names: new Set(["aloe vera"]) }],
    [
      OTHER,
      {
        latinName: "Monstera adansonii",
        cultivar: "Variegata",
        names: new Set(["monstera adansonii", "albo variegata"]),
      },
    ],
  ]);
  rows: Correction[] = [];
  norms = new Map<string, string>();
  creators = new Map<string, string>();
  votes = new Map<string, Vote>();

  private find(id: string) {
    return this.rows.findIndex((r) => r.id === id);
  }
  private holders(norm: string, except: string) {
    return [...this.entries]
      .filter(([id, e]) => id !== except && e.names.has(norm))
      .map(([id, e]) => ({ speciesId: id, latinName: e.latinName }));
  }
  async speciesValue(_u: string, id: string) {
    const e = this.entries.get(id);
    return e ? { latinName: e.latinName, value: null } : null;
  }
  async tradeNameTarget(_u: string, id: string, norm: string) {
    const e = this.entries.get(id);
    return e ? { latinName: e.latinName, cultivar: e.cultivar, holds: e.names.has(norm) } : null;
  }
  async create(userId: string, v: Parameters<CorrectionStore["create"]>[1]) {
    const dup = this.rows.find(
      (r) =>
        r.status === "open" &&
        r.speciesId === v.speciesId &&
        (v.field === "tradeName"
          ? this.norms.get(r.id) === v.norm
          : r.field === v.field && r.proposedValue === v.proposedValue),
    );
    if (dup) return { duplicate: dup.id };
    const row: Correction = {
      id: `00000000-0000-4000-8000-${String(this.rows.length).padStart(12, "0")}`,
      speciesId: v.speciesId,
      latinName: this.entries.get(v.speciesId)?.latinName ?? "",
      field: v.field,
      oldValue: null,
      proposedValue: v.proposedValue,
      reason: v.reason,
      source: v.source,
      status: "open",
      createdAt: "2027-01-01T00:00:00Z",
      decidedAt: null,
      decisionReason: null,
    };
    this.rows.push(row);
    this.creators.set(row.id, userId);
    if (v.norm) this.norms.set(row.id, v.norm);
    return row;
  }
  async vote(): Promise<VoteOutcome> {
    return "voted";
  }
  async listForSpecies(userId: string, id: string): Promise<readonly OpenCorrection[] | null> {
    if (!this.entries.has(id)) return null;
    return this.rows
      .filter((r) => r.status === "open" && r.speciesId === id)
      .map((r) => ({
        id: r.id,
        field: r.field as ProposalField,
        proposedValue: r.proposedValue,
        reason: r.reason,
        source: r.source,
        createdAt: r.createdAt,
        confirmations: 0,
        disputes: 0,
        myVote: null,
        mine: this.creators.get(r.id) === userId,
      }));
  }
  async listOpen(): Promise<readonly CorrectionEntry[]> {
    return this.rows
      .filter((r) => r.status === "open")
      .map((r) => ({
        ...r,
        currentValue: null,
        confirmations: 0,
        disputes: 0,
        duplicates:
          r.field === "tradeName" ? this.holders(this.norms.get(r.id) ?? "", r.speciesId) : [],
      }));
  }
  async listMine(userId: string) {
    return this.rows.filter((r) => this.creators.get(r.id) === userId);
  }
  async accept(_u: string, id: string) {
    const i = this.find(id);
    const row = this.rows[i];
    if (!row) return "not_found" as const;
    if (row.status !== "open") return "decided" as const;
    if (row.proposedValue === null) return "no_value" as const;
    const norm = this.norms.get(id) ?? "";
    const own = this.entries.get(row.speciesId);
    if (own?.names.has(norm)) return "no_change" as const;
    if (this.holders(norm, row.speciesId).length > 0) return "name_taken" as const;
    own?.names.add(norm);
    this.rows[i] = { ...row, status: "accepted", decidedAt: "2027-01-02T00:00:00Z" };
    return { version: null };
  }
  async withdraw() {
    return "not_found" as const;
  }
  async reject(_u: string, id: string, reason: string) {
    const i = this.find(id);
    const row = this.rows[i];
    if (!row) return "not_found" as const;
    if (row.status !== "open") return "decided" as const;
    this.rows[i] = {
      ...row,
      status: "rejected",
      decidedAt: "2027-01-02T00:00:00Z",
      decisionReason: reason,
    };
    return "rejected" as const;
  }
  async history(): Promise<readonly FieldVersion[] | null> {
    return [];
  }
  async revert() {
    return "not_found" as const;
  }
}

let idem: InMemoryIdempotencyStore;
let store: TradeStore;
let review: InMemoryReview;
let n = 0;
const call = <E, A>(op: Operation<E, A>, userId: string | null, input: unknown) =>
  execute(op, { idempotency: idem }, { context: { userId }, input, idempotencyKey: `t${++n}` });
const propose = (user = "keeper", speciesId = CULTIVAR, extra: object = {}) =>
  call(catalogCorrect(store), user, {
    speciesId,
    field: "tradeName",
    value: "Albo Variegata",
    reason: "Gärtnerei-Etikett",
    ...extra,
  });
const tradeNames = (id: string) => [...(store.entries.get(id)?.names ?? [])];

beforeEach(() => {
  idem = new InMemoryIdempotencyStore();
  store = new TradeStore();
  review = new InMemoryReview({ operator: ["operator"], reviewer: ["reviewer"] });
});

describe("US-VAR-01 a keeper proposes a trade name; the entry stays unchanged until review", () => {
  it("stores an open trade-name proposal for an approved cultivar and changes no name of the entry", async () => {
    const r = await propose();
    expect(r.ok && r.value).toMatchObject({
      status: "open",
      field: "tradeName",
      proposedValue: "Albo Variegata",
      reason: "Gärtnerei-Etikett",
    });
    expect(tradeNames(CULTIVAR)).toEqual(["monstera deliciosa"]);
  });

  it("needs a value: a report without one is refused, nothing is stored (US-VAR-01, P-03)", async () => {
    const r = await propose("keeper", CULTIVAR, { value: null });
    expect(!r.ok && r.error.code).toBe("input.invalid");
    expect(!r.ok && r.error.details).toEqual([{ field: "value", code: "input.invalid" }]);
    expect(store.rows).toHaveLength(0);
  });

  it("refuses a trade name of more than 160 characters (US-VAR-01)", async () => {
    const r = await propose("keeper", CULTIVAR, { value: "x".repeat(161) });
    expect(!r.ok && r.error.code).toBe("input.invalid");
    expect(store.rows).toHaveLength(0);
  });

  it("refuses a value without any letter or digit, because it folds to nothing (US-VAR-01)", async () => {
    const r = await propose("keeper", CULTIVAR, { value: "--- ***" });
    expect(!r.ok && r.error.code).toBe("input.invalid");
    expect(store.rows).toHaveLength(0);
  });

  it("takes a trade name only for an approved cultivar; a plain entry answers with input.invalid (US-VAR-01)", async () => {
    const r = await propose("keeper", PLAIN);
    expect(!r.ok && r.error.code).toBe("input.invalid");
    expect(!r.ok && r.error.details).toEqual([{ field: "field", code: "input.invalid" }]);
    expect(store.rows).toHaveLength(0);
  });

  it("answers an unknown or invisible entry like a missing one (US-VAR-01, P-04)", async () => {
    const r = await propose("keeper", "6f1c2f0e-4b8a-4c52-9d51-0a3f6f2c7e99");
    expect(!r.ok && r.error.code).toBe("species.not_found");
  });

  it("refuses a name the entry already has, as name or trade name (correction.no_change)", async () => {
    const r = await propose("keeper", CULTIVAR, { value: "Monstera  Deliciosa" });
    expect(!r.ok && r.error.code).toBe("correction.no_change");
    expect(store.rows).toHaveLength(0);
  });

  it("points a second keeper with the same name to the open proposal, also when only the folding differs (US-VAR-01)", async () => {
    const first = await propose("anna");
    const second = await propose("bert", CULTIVAR, { value: "albo-variegata" });
    expect(!second.ok && second.error.code).toBe("correction.duplicate_open");
    expect(!second.ok && second.error.data).toEqual({ id: store.rows[0]?.id });
    expect(first.ok).toBe(true);
    expect(store.rows).toHaveLength(1);
  });

  it("needs sign-in (US-VAR-01)", async () => {
    const r = await propose(null as unknown as string);
    expect(!r.ok && r.error.code).toBe("access.not_signed_in");
  });
});

describe("US-VAR-01 a reviewer sees the duplicate hint and decides; the entry changes only on accept", () => {
  it("the review list names the other approved entries that hold the name (duplicate hint)", async () => {
    await propose();
    const r = await catalogCorrections(store, review, "reviewer");
    expect(r.ok && r.value.entries[0]?.duplicates).toEqual([
      { speciesId: OTHER, latinName: "Monstera adansonii" },
    ]);
  });

  it("accepting adds the name to the entry as a trade name and raises no catalog version", async () => {
    const c = await propose("anna", CULTIVAR, { value: "Albo Striata" });
    const r = await call(catalogCorrectionAccept(store, review), "reviewer", {
      id: c.ok ? c.value.id : "",
    });
    expect(r.ok && r.value).toMatchObject({ status: "accepted", version: null });
    expect(tradeNames(CULTIVAR)).toContain("albo striata");
  });

  it("accepting refuses a name another entry holds (correction.name_taken) and the proposal stays open", async () => {
    const c = await propose("anna", CULTIVAR, { value: "Albo Variegata" });
    const r = await call(catalogCorrectionAccept(store, review), "reviewer", {
      id: c.ok ? c.value.id : "",
    });
    expect(!r.ok && r.error.code).toBe("correction.name_taken");
    expect(store.rows[0]?.status).toBe("open");
    expect(tradeNames(CULTIVAR)).toEqual(["monstera deliciosa"]);
  });

  it("accepting a name the entry already holds stays open with correction.no_change", async () => {
    const c = await propose("anna");
    const id = c.ok ? c.value.id : "";
    store.entries.get(CULTIVAR)?.names.add("albo variegata");
    const r = await call(catalogCorrectionAccept(store, review), "reviewer", { id });
    expect(!r.ok && r.error.code).toBe("correction.no_change");
    expect(store.rows[0]?.status).toBe("open");
  });

  it("rejecting keeps the entry unchanged and the keeper sees the reason (US-VAR-01)", async () => {
    const c = await propose("anna");
    const id = c.ok ? c.value.id : "";
    const r = await call(catalogCorrectionReject(store, review), "reviewer", {
      id,
      reason: "Der Name steht nur auf einem Etikett, nicht in einer Quelle.",
    });
    expect(r.ok && r.value.status).toBe("rejected");
    expect(tradeNames(CULTIVAR)).toEqual(["monstera deliciosa"]);
    const mine = await myCorrections(store, "anna");
    expect(mine.ok && mine.value[0]?.decisionReason).toContain("Etikett");
  });

  it("keepers cannot accept or reject a trade name (US-VAR-01, P-04)", async () => {
    const c = await propose("anna");
    const id = c.ok ? c.value.id : "";
    const acc = await call(catalogCorrectionAccept(store, review), "keeper", { id });
    const rej = await call(catalogCorrectionReject(store, review), "keeper", {
      id,
      reason: "nein",
    });
    expect(!acc.ok && acc.error.code).toBe("access.denied");
    expect(!rej.ok && rej.error.code).toBe("access.denied");
    expect(store.rows[0]?.status).toBe("open");
  });
});

describe("US-VAR-01 the trade name is outside the history and the revert", () => {
  it("history and revert refuse the trade name field; they work for the three catalog fields only", async () => {
    const h = await catalogFieldHistory(store, review, "reviewer", {
      speciesId: CULTIVAR,
      field: "tradeName",
    });
    const rev = await call(catalogFieldRevert(store, review), "reviewer", {
      speciesId: CULTIVAR,
      field: "tradeName",
      version: 1,
    });
    expect(!h.ok && h.error.code).toBe("input.invalid");
    expect(!rev.ok && rev.error.code).toBe("input.invalid");
  });

  it("the keeper's own list shows the trade-name proposal with its field, and another keeper sees none (P-04, P-05)", async () => {
    await propose("anna");
    const mine = await myCorrections(store, "anna");
    const other = await myCorrections(store, "bert");
    expect(mine.ok && mine.value.map((c) => c.field)).toEqual(["tradeName"]);
    expect(other.ok && other.value).toEqual([]);
  });
});

describe("US-VAR-01 the type keeps the three catalog fields apart from the trade name", () => {
  it("the trade name is one of the proposal fields and the store gets its folded name", async () => {
    let seen: { field: string; norm: string | null } | null = null;
    const create = store.create.bind(store);
    store.create = async (u, v) => {
      seen = { field: v.field, norm: v.norm ?? null };
      return create(u, v);
    };
    await propose("anna", CULTIVAR, { value: "Albo-Variegata" });
    expect(seen).toEqual({ field: "tradeName", norm: "albo variegata" });
  });
});
