import { openPool } from "@pflanzendex/db";
import { runCatalogLoad } from "./cli.ts";

// Usage (production, inside the api container): `pnpm run catalog:load -- --dry-run`, then
// `pnpm run catalog:load -- --confirm <database name>`. See docs/guides/operations/release-and-rollback.md.
// The first two entries of argv are the runtime and this script: the options start after them.
const FIRST_OPTION_INDEX = 2;
process.exitCode = await runCatalogLoad({
  argv: process.argv.slice(FIRST_OPTION_INDEX),
  env: process.env,
  openPool: (url) => openPool(url),
  out: (line) => console.log(line),
  now: () => new Date(),
});
