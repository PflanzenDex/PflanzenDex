import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runImageBackfill } from "@pflanzendex/core";
import type {
  CatalogNames,
  ImageBackfillResult,
  ImageReport,
  SourceClient,
  TaxonImageStore,
} from "@pflanzendex/core";
import { checkDbRoles, openPool, roleCheckMode, testDatabaseUrl } from "@pflanzendex/db";
import type { Pool } from "pg";
import { createMemorySourceCache, createSourceClient } from "../../kernel";
import { taxonImageDependencies } from "./taxon-images";

// The picture backfill (US-POK-03, FR-POK-07, issue 2979) run once from the command line, the operator step for a database
// that the deploy switch `TAXON_IMAGES` does not reach: `pnpm run taxon-images:backfill` is the dry run, with
// `--confirm <database name>` it writes. The work is `runImageBackfill`, the same call the job makes in the api process.

const USAGE =
  "Usage: pnpm run taxon-images:backfill [--dry-run] [--confirm <database name>]   (env DATABASE_URL; without --confirm it is a dry run)";

export interface CliDeps {
  readonly argv: readonly string[];
  readonly env: NodeJS.ProcessEnv;
  readonly openPool: (url: string) => Pool;
  /** The source client: throttled and cached, with the user agent of the api. */
  readonly sources: SourceClient;
  readonly out: (line: string) => void;
  readonly now: () => Date;
  /** The catalog names and the picture store of the pool; tests pass their own, the default is the database. */
  readonly dependencies?: (pool: Pool) => { names: CatalogNames; store: TaxonImageStore };
}

/** Host and database of the URL for the summary; never the user or the password. */
export function describeTarget(databaseUrl: string): { target: string; database: string } {
  const url = new URL(databaseUrl);
  const database = decodeURIComponent(url.pathname.slice(1));
  return { target: `${url.host}/${database}`, database };
}

const option = (argv: readonly string[], name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

/** `string` is the reason to refuse. */
function readRequest(
  argv: readonly string[],
): { dryRun: boolean; confirm: string | undefined } | string {
  const unknown = argv.filter(
    (a, i) => !["--dry-run", "--confirm"].includes(a) && argv[i - 1] !== "--confirm",
  );
  if (unknown.length > 0) return `Unknown argument: ${unknown.join(" ")}. ${USAGE}`;
  if (argv.includes("--confirm") && !option(argv, "--confirm"))
    return `--confirm needs the database name. ${USAGE}`;
  return { dryRun: argv.includes("--dry-run"), confirm: option(argv, "--confirm") };
}

/** One line per species as it ends: what happened and why (P-10). */
export function lineOf(r: ImageReport): string {
  const o = r.outcome;
  const name = r.lookupName === r.latinName ? r.latinName : `${r.latinName} (as ${r.lookupName})`;
  if (o.status === "stored" || o.status === "would_store")
    return `${name}: ${o.status} ${o.license}`;
  if (o.status === "license_not_allowed") return `${name}: license_not_allowed "${o.license}"`;
  if (o.status === "failed") return `${name}: failed ${o.code}`;
  return `${name}: ${o.status}`;
}

function summarize(result: ImageBackfillResult, write: boolean, say: (line: string) => void) {
  const c = result.counts;
  say(
    `${write ? `Stored ${c.stored}` : `Would store ${c.would_store}`}; no article ${c.no_article}; article without picture ${c.no_image}; ` +
      `not a Commons file ${c.not_on_commons}; license not allowed ${c.license_not_allowed}; failed ${c.failed}.`,
  );
  const refused = Object.entries(result.refusedLicenses).sort((a, b) => b[1] - a[1]);
  if (refused.length > 0) {
    say(
      "Licenses that kept a picture out (a species stays without a picture, never a guessed license):",
    );
    for (const [name, n] of refused) say(`  ${n} x ${name}`);
  }
  say(
    write
      ? "Done. Species without a picture stay unknown; a rerun asks only them."
      : "Dry run: nothing was written. Requests were sent to Wikipedia, Wikidata and Wikimedia Commons.",
  );
}

/**
 * Operator command for the catalog pictures: for each approved species without a stored picture, find its Commons picture with
 * license and author and store it (never replaces the taxonomy tree). Dry run unless `--confirm <database name>` names the
 * database it writes to, one request at a time through the source client, one line per species, exit 1 if a refusal or a
 * species failed (the others are done and stay, P-10). Returns the exit code.
 */
export async function runTaxonImagesCli(deps: CliDeps): Promise<number> {
  const say = deps.out;
  const request = readRequest(deps.argv);
  if (typeof request === "string") {
    say(request);
    return 1;
  }
  const databaseUrl = deps.env["DATABASE_URL"] ?? testDatabaseUrl();
  let target: ReturnType<typeof describeTarget>;
  try {
    target = describeTarget(databaseUrl);
  } catch {
    say("DATABASE_URL cannot be parsed as a database URL (the value is not printed).");
    return 1;
  }
  if (!request.dryRun && request.confirm !== undefined && request.confirm !== target.database) {
    say(
      `Refused: --confirm names "${request.confirm}", this database is "${target.database}"; nothing was asked or written.`,
    );
    return 1;
  }
  const write = !request.dryRun && request.confirm !== undefined;
  const pool = deps.openPool(databaseUrl);
  try {
    say(`Catalog pictures, ${deps.now().toISOString()}`);
    say(`Target: ${target.target} (${write ? "write" : "dry run"})`);
    await checkDbRoles(pool, roleCheckMode(deps.env), say);
    const result = await runImageBackfill({
      ...(deps.dependencies ?? taxonImageDependencies)(pool),
      sources: deps.sources,
      write,
      now: deps.now,
      onReport: (r) => say(lineOf(r)),
    });
    summarize(result, write, say);
    return result.counts.failed > 0 ? 1 : 0;
  } catch (error) {
    say(
      `Failed: ${error instanceof Error ? error.message : String(error)}. Pictures stored before stay; run it again.`,
    );
    return 1;
  } finally {
    await pool.end();
  }
}

// eslint-disable-next-line security/detect-non-literal-fs-filename -- argv[1] is the path this file was started with: compared, never read
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // The same source client as the api process: throttled, cached, with its user agent (see main.ts).
  const userAgent = `PflanzenDex/${process.env["APP_VERSION"] ?? "dev"} (https://github.com/PflanzenDex/PflanzenDex)`;
  const FIRST_OPTION_INDEX = 2; // node and the script path come first
  process.exitCode = await runTaxonImagesCli({
    argv: process.argv.slice(FIRST_OPTION_INDEX),
    env: process.env,
    openPool: (url) => openPool(url),
    sources: createSourceClient({
      fetch,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: Date.now,
      cache: createMemorySourceCache(),
      userAgent,
    }),
    out: (line) => console.log(line),
    now: () => new Date(),
  });
}
