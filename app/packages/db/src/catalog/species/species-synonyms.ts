import type { Pool } from "pg";

/**
 * Synonyms of the approved species by Latin name (US-POK-03): the other names the taxonomy build tries when OpenTree does
 * not know a name. The species are those of `approvedLatinNames`; owner connection, no account.
 */
export async function readApprovedSynonyms(
  pool: Pool,
): Promise<ReadonlyMap<string, readonly string[]>> {
  const r = await pool.query<{ latin_name: string; display: string }>(
    `select a.latin_name, n.display from species a
        join species_name n on n.species_id = a.id and n.field in ('latin', 'synonym')
          and n.display <> a.latin_name
      where a.cultivar is null and a.epithet is not null
        and exists (select from review_case v where v.object_kind = 'species' and v.object_id = a.id
                       and v.status in ('curated', 'reviewed'))
      order by a.latin_name, n.display`,
  );
  const synonyms = new Map<string, string[]>();
  for (const row of r.rows) {
    synonyms.set(row.latin_name, [...(synonyms.get(row.latin_name) ?? []), row.display]);
  }
  return synonyms;
}
