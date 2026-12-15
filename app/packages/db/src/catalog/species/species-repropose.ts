import type { Pool, PoolClient } from "pg";
import { withAccount } from "../../kernel/index.ts";
import { COLUMN, FIELDS, VISIBLE, load } from "./species-read.ts";

// The shapes are the interfaces of `core` (type-only import through its public entry, AB-2).
import type { Species, SpeciesCreation, SpeciesName, SpeciesValues } from "@pflanzendex/core";

/** Why `catalog_repropose` refused: nothing was written (US-BES-10). */
export type ReproposeRefusal = "not_found" | "not_rejected" | "not_yours";

/** A visible species other than `id` with a Latin or synonym name in `names`: the duplicate check of `create`. */
async function duplicateOf(
  c: PoolClient,
  id: string,
  names: readonly SpeciesName[],
): Promise<string | undefined> {
  const key = names.filter((n) => n.field === "latin" || n.field === "synonym");
  const r = await c.query<{ id: string }>(
    `select n.species_id as id from species_name n
      where n.field in ('latin', 'synonym') and n.norm = any($1) and n.species_id <> $2
        and exists (select from species a where a.id = n.species_id and ${VISIBLE})
      limit 1`,
    [key.map((n) => n.norm), id],
  );
  return r.rows[0]?.id;
}

/**
 * Puts a rejected proposal of the caller back into the review queue, in place (US-BES-10, Q-166). The duplicate check
 * and the function `catalog_repropose` (SECURITY DEFINER, re-checks ownership and status) run in one transaction; a
 * duplicate or a refusal writes nothing. The species keeps its id, so every reference stays.
 */
export function reproposeSpecies(
  pool: Pool,
  userId: string,
  id: string,
  proposal: { readonly values: SpeciesValues; readonly names: readonly SpeciesName[] },
): Promise<SpeciesCreation | ReproposeRefusal> {
  const { values: w, names } = proposal;
  return withAccount(pool, userId, async (c): Promise<SpeciesCreation | ReproposeRefusal> => {
    const present = await load(c, await duplicateOf(c, id, names), VISIBLE);
    if (present) return { kind: "duplicate", value: present };
    const values = Object.fromEntries(FIELDS.map((f) => [COLUMN[f], w[f]]));
    const wanted = names.map((n) => ({ field: n.field, display: n.display, norm: n.norm }));
    const r = await c.query<{ result: string }>(
      "select catalog_repropose($1, $2::jsonb, $3::jsonb) as result",
      [id, JSON.stringify(values), JSON.stringify(wanted)],
    );
    const result = r.rows[0]?.result;
    if (result !== "ok") return result as ReproposeRefusal;
    return { kind: "fresh", value: (await load(c, id, VISIBLE)) as Species };
  });
}
