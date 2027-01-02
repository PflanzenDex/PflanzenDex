import { execute, type Operation } from "../kernel";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import { speciesPropose } from "./species/naming/propose";
import { InMemorySpecies } from "./species/test-helpers";
import { catalogPropose } from "./propose";
import { InMemoryReview } from "./review/review-fake";
import { FULL } from "./review/review-sample";

export { FULL };
export { InMemoryReview };

export class ReviewWorld {
  readonly species: InMemorySpecies;
  readonly reviews: InMemoryReview;
  private readonly idem = new InMemoryIdempotencyStore();
  private counter = 0;

  /** `cap`: the visible cap of the species search (FR-BES-24), for tests of the cut result. */
  constructor(cap?: number) {
    this.species = new InMemorySpecies(cap);
    this.reviews = new InMemoryReview(
      { operator: ["operator"], reviewer: ["reviewer"] },
      this.species,
    );
    this.species.reviewers.push("operator", "reviewer");
  }

  call<E, A>(op: Operation<E, A>, userId: string | null, input: unknown) {
    return execute(
      op,
      { idempotency: this.idem },
      { context: { userId }, input, idempotencyKey: `k${++this.counter}` },
    );
  }

  /** The keeper proposes a species; returns species id and review case id (both created like the adapter does). */
  async proposeSpecies(userId: string, values: Record<string, unknown> = FULL) {
    const s = await this.call(speciesPropose(this.species), userId, values);
    if (!s.ok) throw new Error(`species.propose failed: ${s.error.code}`);
    const c = await this.call(catalogPropose(this.reviews), userId, {
      objectKind: "species",
      objectId: s.value.id,
      status: "proposal",
    });
    if (!c.ok) throw new Error(`catalog.propose failed: ${c.error.code}`);
    return { speciesId: s.value.id, caseId: c.value.id };
  }

  /** An approved species (operator batch). */
  async approvedSpecies(values: Record<string, unknown>) {
    const p = await this.proposeSpecies("operator", values);
    this.species.approve(p.speciesId);
    const i = this.reviews.rows.findIndex((z) => z.id === p.caseId);
    const row = this.reviews.rows[i];
    if (row) this.reviews.rows[i] = { ...row, status: "reviewed" };
    return p;
  }
}
