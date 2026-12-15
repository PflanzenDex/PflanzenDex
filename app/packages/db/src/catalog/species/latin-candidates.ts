import type { Pool } from "pg";
import { withAccount } from "../../kernel/index.ts";

// The shape is the type of `core` (type-only import through its public entry, AB-2).
import type { LatinCandidate } from "@pflanzendex/core";

/**
 * Approved species whose normalized Latin name is `minLength` to `maxLength` characters long (Q-164): the candidates of
 * the near-spelling hint. The length window is the only narrowing; the edit distance is computed by the caller.
 */
export async function latinCandidates(
  pool: Pool,
  userId: string,
  minLength: number,
  maxLength: number,
): Promise<readonly LatinCandidate[]> {
  const r = await withAccount(pool, userId, (c) =>
    c.query<LatinCandidate>(
      `select a.id, a.latin_name as "latinName", n.norm
         from species_name n join species a on a.id = n.species_id
        where n.field = 'latin' and a.review_status in ('curated', 'reviewed')
          and char_length(n.norm) between $1 and $2
        order by n.norm, a.id`,
      [minLength, maxLength],
    ),
  );
  return r.rows;
}
