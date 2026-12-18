import { ensureTestOwnerDatabase } from "./kernel/index.ts";

// Vitest global setup of every package that talks to the test database (#294, QG-D1): makes sure the non-superuser
// owner role and its database exist before the first test file opens `openOwnerPool()`.
// The catalog seeds (US-BES-12) run only when the migrate CLI starts them; unit test databases must not get them, so
// the default is `off` (a test that runs the seeds sets `CATALOG_SEED` itself or calls `applySeeds`).
export default async function setup(): Promise<void> {
  process.env["CATALOG_SEED"] ??= "off";
  await ensureTestOwnerDatabase();
}
