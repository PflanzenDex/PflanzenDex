import { fileURLToPath } from "node:url";
import { migrate } from "./migrate.ts";
import { openPool } from "./connection/connection.ts";
import { checkDbRoles, roleCheckMode } from "./connection/role-check.ts";
import { startSeeds } from "../start-seeds.ts";

// Aufruf: `DATABASE_URL=postgres://... pnpm --filter @pflanzendex/db run migrate`
// The catalog seeds (US-BES-12) sit next to the migrations: `../../` is `packages/db` from `src/kernel` and `dist/kernel`.
const SEED_DIRECTORY = fileURLToPath(new URL("../../seeds/catalog", import.meta.url));
const url = process.env["DATABASE_URL"] ?? process.env["PFLANZENDEX_TEST_DATABASE_URL"];
const pool = openPool(url);
try {
  // Before the first statement: the migrations create the policies and functions that depend on who the owner is (#907).
  await checkDbRoles(pool, roleCheckMode(process.env), (message) => console.warn(message));
  const fresh = await migrate(pool);
  console.log(fresh.length ? `Applied: ${fresh.join(", ")}` : "Schema is up to date.");
  // After the schema: the seeds write the catalog tables that the migrations create (CATALOG_SEED=off skips them).
  const seeds = await startSeeds(pool, SEED_DIRECTORY, process.env);
  if (seeds === null) console.log("Catalog seeds: off (CATALOG_SEED=off).");
  for (const s of seeds ?? []) {
    console.log(
      `Catalog seed ${s.name}: ${s.state}, created ${s.created}, skipped ${s.skipped.length}, folded ${s.folded.length}, held trade names ${s.heldTradeNames.length}, values set ${s.set}, kept ${s.kept.length}, ambiguous ${s.ambiguous.length}, duplicate ${s.duplicate.length}`,
    );
  }
} finally {
  await pool.end();
}
