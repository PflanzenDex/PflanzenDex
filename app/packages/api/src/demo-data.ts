import type { Pool } from "pg";
import type { AppOptions } from "./app-options";
import type { Subjects } from "../perf/demo-seed/access/subjects.ts";
import { seedAll } from "../perf/demo-seed/accounts/seed-all.ts";
import { seedCatalog } from "../perf/catalog-seed/seed-catalog.ts";
import { SEED_SPECIES } from "../perf/catalog-seed/species-list.ts";
import {
  DEMO_ACCOUNTS,
  DEMO_SUBJECTS,
  createDemoTokens,
  demoReset,
  type DemoOptions,
  type DemoReset,
  type DemoTokens,
} from "./demo";

// The demo data of the test host (US-ACC-07): the base seed of the three demo accounts (the data of `make db-seed`, run in
// this process with the synthetic subjects) and the catalog species its plants point at. Only main.ts imports this file, so
// the app never depends on the seed code of `perf/`. It sits beside the demo module, not in it: the seed reaches the app
// through `perf/`, and the module boundary admits only its public interface. The seed's own guard (`assertSeedAllowed`) is not used: it is the local
// command's lock, and this runs on the server by the switch `DEMO_MODE` alone.

// The seed names its three accounts test, test2 and test3; they map to Anna, Ben and Clara (in this order).
const SUBJECTS: Subjects = {
  test: DEMO_ACCOUNTS[0].subject,
  test2: DEMO_ACCOUNTS[1].subject,
  test3: DEMO_ACCOUNTS[2].subject,
};

/**
 * Deletes the three demo accounts and seeds them again. The rows go with the foreign keys; their photos go first from the
 * object store (when configured), so no object outlives its row. Only the subjects of the demo accounts are touched; the
 * subjects are constants, never request input.
 */
export async function resetDemoData(pool: Pool, media?: AppOptions["media"]): Promise<void> {
  const accounts = await pool.query<{ id: string }>(
    "select id from account where subject = any($1)",
    [DEMO_SUBJECTS],
  );
  if (media) {
    for (const { id } of accounts.rows) {
      const cleared = await media.store.deleteAll(id);
      if (!cleared.ok) throw new Error(`demo photos not removed: ${cleared.error.code}`);
    }
  }
  await pool.query("delete from account where subject = any($1)", [DEMO_SUBJECTS]);
  await seedCatalog(pool, SEED_SPECIES);
  await seedAll(pool, {
    subjects: SUBJECTS,
    withPhotos: media !== undefined,
    ...(media ? { media } : {}),
    log: () => undefined,
  });
}

/** The demo options of the server (US-ACC-07): the tokens of this process and the reset of the data before a session. */
export async function demoOptions(pool: Pool, media?: AppOptions["media"]): Promise<DemoOptions> {
  const tokens: DemoTokens = await createDemoTokens();
  const reset: DemoReset = demoReset({ reset: () => resetDemoData(pool, media) });
  return { tokens, reset };
}
