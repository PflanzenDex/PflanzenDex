import type {
  Species,
  SpeciesCreation,
  SpeciesName,
  SpeciesPosition,
  SpeciesSearch,
  SpeciesSearchOptions,
  SpeciesStore,
  SpeciesHit,
  SpeciesValues,
} from "./types";

import type { ApprovedDuplicate, ApprovedTwin } from "../types";

const RANK = { latin: 0, german: 1, english: 2, synonym: 3, trade: 4 } as const;

type Row = Species & { creator: string; names: readonly SpeciesName[] };

const isApproved = (z: Row) => z.reviewStatus === "curated" || z.reviewStatus === "reviewed";
const latinKeyOf = (z: Row) => z.names.find((n) => n.field === "latin")?.norm ?? "";

/** In-memory adapter for tests only; the real adapter lives in `db`. Visibility as in FR-BES-11. */
export class InMemorySpecies implements SpeciesStore {
  readonly rows: Row[] = [];
  /** Set by a test of a merged entry (US-VAR-03); without it no id was merged. */
  mergedEntry?: (userId: string, id: string) => Promise<string | null>;
  /** `cap` simulates the visible cap of the search (FR-BES-24); without it the fake shows every match. */
  constructor(private readonly cap = Number.POSITIVE_INFINITY) {}

  /** Simulates approval by a reviewer (BES-10): the species is then visible to everyone. */
  approve(id: string): void {
    const i = this.rows.findIndex((z) => z.id === id);
    const z = this.rows[i];
    if (z) this.rows[i] = { ...z, reviewStatus: "reviewed" };
  }

  /** The approved species that holds this Latin name key, other than `exceptId` (the approval check, US-BES-10). */
  approvedTwin(key: string, exceptId: string): ApprovedTwin | null {
    const z = this.rows.find((x) => x.id !== exceptId && isApproved(x) && latinKeyOf(x) === key);
    return z ? { id: z.id, latinName: z.latinName } : null;
  }

  /** The Latin names that two or more approved species hold, each with its species (the duplicates, US-BES-10). */
  approvedDuplicates(): ApprovedDuplicate[] {
    const groups = new Map<string, Row[]>();
    for (const z of this.rows.filter(isApproved)) {
      const key = latinKeyOf(z);
      groups.set(key, [...(groups.get(key) ?? []), z]);
    }
    return [...groups.values()]
      .filter((g) => g.length > 1)
      .map((g) => {
        const species = g
          .map((z) => ({ id: z.id, latinName: z.latinName }))
          .sort((a, b) => a.latinName.localeCompare(b.latinName) || a.id.localeCompare(b.id));
        return { latinName: species[0]?.latinName ?? "", species };
      })
      .sort((a, b) => a.latinName.localeCompare(b.latinName));
  }

  private visible(userId: string): Row[] {
    return this.rows.filter(
      (z) =>
        z.reviewStatus !== "merged" &&
        (z.creator === userId || ["curated", "reviewed"].includes(z.reviewStatus)),
    );
  }

  private asValue(userId: string, z: Row): Species {
    const { creator, names, ...species } = z;
    void names;
    return { ...species, own: creator === userId };
  }

  /** The species each account has caught: the input of the `uncaught` filter. */
  readonly caught = new Map<string, ReadonlySet<string>>();

  /** The visible species with a name that `matches`; `listAll` keeps the others too, without a hit. */
  private hitsOf(userId: string, matches: (n: SpeciesName) => boolean, listAll = false) {
    const hits: SpeciesHit[] = [];
    for (const z of this.visible(userId)) {
      const matching = z.names.filter(matches).sort((a, b) => RANK[a.field] - RANK[b.field])[0];
      const hit = matching ? { field: matching.field, display: matching.display } : null;
      if (listAll || matching) hits.push({ ...this.asValue(userId, z), hit });
    }
    return hits;
  }

  async search(
    userId: string,
    norm: string | null,
    options: SpeciesSearchOptions = {},
  ): Promise<SpeciesSearch> {
    const hits = this.hitsOf(userId, (n) => norm === null || n.norm.includes(norm), norm === null);
    const order = (a: SpeciesPosition, b: SpeciesPosition) =>
      a.latinName.localeCompare(b.latinName) || a.id.localeCompare(b.id);
    const { difficulty, own, uncaught, after } = options;
    const all = hits
      .filter(
        (z) =>
          (difficulty === undefined || z.difficulty === difficulty) &&
          (!own || z.own) &&
          (!uncaught || !this.caught.get(userId)?.has(z.id)) &&
          (!after || order(z, after) > 0),
      )
      .sort(order);
    return { species: all.slice(0, this.cap), more: all.length > this.cap };
  }

  /** Like the adapter: a name equal to `norm` as a whole, no cap (FR-BES-24). */
  async exact(userId: string, norm: string): Promise<SpeciesHit[]> {
    return this.hitsOf(userId, (n) => n.norm === norm).sort((a, b) =>
      a.latinName.localeCompare(b.latinName),
    );
  }

  async latinCandidates(userId: string, minLength: number, maxLength: number) {
    return this.visible(userId)
      .filter(
        (z) =>
          isApproved(z) && latinKeyOf(z).length >= minLength && latinKeyOf(z).length <= maxLength,
      )
      .map((z) => ({ id: z.id, latinName: z.latinName, norm: latinKeyOf(z) }));
  }

  async find(userId: string, id: string): Promise<Species | null> {
    const z = this.visible(userId).find((x) => x.id === id);
    return z ? this.asValue(userId, z) : null;
  }

  async findMany(userId: string, ids: readonly string[]) {
    return Promise.all(ids.map((id) => this.find(userId, id)));
  }

  /** Roles for `findForReview` (reviewers see foreign proposals). */
  reviewers: string[] = [];

  async findForReview(userId: string, id: string): Promise<Species | null> {
    const z = this.rows.find(
      (x) => x.id === id && (this.reviewers.includes(userId) || this.visible(userId).includes(x)),
    );
    return z && z.reviewStatus !== "merged" ? this.asValue(userId, z) : null;
  }

  async create(
    userId: string,
    w: SpeciesValues,
    names: readonly SpeciesName[],
  ): Promise<SpeciesCreation> {
    const key = new Set(names.filter((n) => n.field !== "german" && n.field !== "english"));
    const present = this.visible(userId).find((z) =>
      z.names.some(
        (n) =>
          (n.field === "latin" || n.field === "synonym") && [...key].some((s) => s.norm === n.norm),
      ),
    );
    if (present) return { kind: "duplicate", value: this.asValue(userId, present) };
    const id = `00000000-0000-4000-8000-${String(this.rows.length + 1).padStart(12, "0")}`;
    const row: Row = {
      ...w,
      id,
      reviewStatus: "proposal",
      createdBy: "user",
      own: true,
      version: 1,
      creator: userId,
      names,
    };
    this.rows.push(row);
    return { kind: "fresh", value: this.asValue(userId, row) };
  }

  /** As the database (US-BES-10, Q-166): a duplicate first, then the refusals; the row keeps its id, takes the new values. */
  async repropose(
    userId: string,
    id: string,
    w: SpeciesValues,
    names: readonly SpeciesName[],
  ): Promise<SpeciesCreation | "not_found" | "not_rejected" | "not_yours"> {
    const key = names.filter((n) => n.field === "latin" || n.field === "synonym");
    const dup = this.visible(userId).find(
      (z) =>
        z.id !== id &&
        z.names.some(
          (n) =>
            (n.field === "latin" || n.field === "synonym") && key.some((k) => k.norm === n.norm),
        ),
    );
    if (dup) return { kind: "duplicate", value: this.asValue(userId, dup) };
    const i = this.rows.findIndex((x) => x.id === id);
    const z = this.rows[i];
    if (!z) return "not_found";
    if (z.creator !== userId) return "not_yours";
    if (z.reviewStatus !== "rejected") return "not_rejected";
    const row: Row = { ...z, ...w, reviewStatus: "proposal", reviewReason: null, names };
    this.rows[i] = row;
    return { kind: "fresh", value: this.asValue(userId, row) };
  }
}
