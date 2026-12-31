import type { PoolClient } from "pg";

/**
 * Open drafts of the AI clients that name a merged cultivar entry resolve to the remaining one (US-VAR-03, migration
 * 0051). Structurally the port `EntryRepointer` of the catalog; `ai` does not depend on `catalog`, so it imports no type.
 */
export const AI_ENTRY_REPOINTER = {
  kind: "ai_draft",
  /** Drafts are not counted: the preview names what a keeper owns or wishes for. */
  count: async () => ({}),
  repoint: async (
    client: PoolClient,
    pair: { readonly fromSpeciesId: string; readonly intoSpeciesId: string },
  ): Promise<void> => {
    await client.query("select ai_merge_entry($1, $2)", [pair.fromSpeciesId, pair.intoSpeciesId]);
  },
};
