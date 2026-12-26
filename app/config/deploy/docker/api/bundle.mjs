// Bundles the API, the migration command and the bucket one-shot into plain JavaScript (TE-21, issue 2856), so the runtime
// image needs no tsx, no TypeScript and no dev dependencies. Run in the build stage of the api Dockerfile (cwd /srv/app).
// Only `sharp` stays outside the bundles: it is a native module with a platform package, so the runtime image installs it
// alone. Everything else (hono, aws-sdk, pg, ...) is part of the bundles, and the workspace packages `core` and `db` too.
import { build } from "esbuild";

// A module that has to exist as a real package in node_modules at runtime. `pg-native` is an optional import of `pg`
// that the app never uses.
const external = ["sharp", "pg-native"];

// The bundles are ES modules, but some dependencies are CommonJS and call `require` for Node's own modules.
const banner = {
  js: "import { createRequire as __pdxCreateRequire } from 'node:module'; const require = __pdxCreateRequire(import.meta.url);",
};

const common = {
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node26",
  external,
  banner,
  legalComments: "none",
  outExtension: { ".js": ".mjs" },
  logLevel: "warning",
};

await build({
  ...common,
  entryPoints: ["packages/api/src/main.ts", "packages/api/src/media/ensure-bucket-cli.ts"],
  outdir: "packages/api/dist",
  entryNames: "[name]",
});

// The migration command finds the migration files relative to its own file (`../../migrations` of packages/db/src/kernel),
// so its bundle sits at the same depth: packages/db/dist/kernel/migrate-cli.mjs.
await build({
  ...common,
  entryPoints: ["packages/db/src/kernel/migrate-cli.ts"],
  outdir: "packages/db/dist/kernel",
  entryNames: "[name]",
});
