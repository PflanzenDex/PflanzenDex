import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";
import type { EntryCounts, EntryPair, EntryRepointer, EntryWording } from "./entry-repointer.ts";

/** Postgres codes of a clash with a write that ran at the same time: unique violation and deadlock. */
const CLASHES = ["23505", "40P01"];
const clashed = (e: unknown) => CLASHES.includes(String((e as { code?: unknown } | null)?.code));

/**
 * Adapter of the merge of two approved cultivar entries (US-VAR-03). The catalog part is `catalog_merge_entries` in the
 * database, which checks the reviewer again; each module then moves its own rows (`EntryRepointer`, ADR 0003). One
 * transaction: a failure anywhere leaves both entries and all keeper data as they were.
 */
export class EntryMergePostgres {
  constructor(
    private readonly pool: Pool,
    private readonly repointers: readonly EntryRepointer[] = [],
  ) {}

  /** What the merge would move, as numbers. Only a reviewer gets an answer; the database refuses everyone else. */
  async counts(userId: string, fromId: string, intoId: string): Promise<EntryCounts> {
    const pair: EntryPair = { fromSpeciesId: fromId, intoSpeciesId: intoId };
    return withAccount(this.pool, userId, async (c) => {
      const counts: EntryCounts = { specimens: 0, careProfiles: 0, wishes: 0 };
      for (const module of this.repointers) Object.assign(counts, await module.count(c, pair));
      return counts;
    });
  }

  async merge(
    userId: string,
    request: {
      readonly fromId: string;
      readonly intoId: string;
      readonly wording: EntryWording;
    },
  ): Promise<"merged" | "refused" | "conflict"> {
    const pair: EntryPair = { fromSpeciesId: request.fromId, intoSpeciesId: request.intoId };
    try {
      return await withAccount(this.pool, userId, async (c) => {
        const r = await c.query<{ outcome: string }>(
          "select catalog_merge_entries($1, $2, $3) as outcome",
          [request.fromId, request.intoId, request.wording.duplicateCorrection],
        );
        // `refused` wrote nothing: the entries changed since the operation looked at them.
        if (r.rows[0]?.outcome !== "merged") return "refused";
        for (const module of this.repointers) await module.repoint(c, pair, request.wording);
        return "merged";
      });
    } catch (e) {
      if (clashed(e)) return "conflict";
      throw e;
    }
  }
}
