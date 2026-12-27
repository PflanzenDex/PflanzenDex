// US-QG-02, issue 3313: the decision of `make test-changed` (pure functions of test-changed-lib.mjs) and its CLI in a temporary repo.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { parseChanges, plan, PACKAGES, vitestArgs } from "./test-changed-lib.mjs";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const CLI = fileURLToPath(new URL("./test-changed-cli.mjs", import.meta.url));

const change = (path, status = "M") => ({ status, path });
const one = (path, status) => plan([change(path, status)]);
/** The mode of each package: "full", "partial" or "skip". */
const modes = (result) => Object.fromEntries(result.packages.map((p) => [p.name, p.mode]));
const ALL_SKIP = { core: "skip", api: "skip", db: "skip", web: "skip" };
const ALL_FULL = { core: "full", api: "full", db: "full", web: "full" };

test("US-QG-02 a change to one web module runs only the web tests, partially", () => {
  const result = one("app/packages/web/src/shared/lib/text-rules/texts.ts");
  assert.deepEqual(modes(result), { ...ALL_SKIP, web: "partial" });
  assert.equal(result.dbNeeded, false, "web needs no test database");
  assert.equal(result.nothingToRun, false);
});

test("US-QG-02 a change to a core module launches core, api, db and web, each partially", () => {
  const result = one("app/packages/core/src/pokedex/plant.ts");
  assert.deepEqual(modes(result), {
    core: "partial",
    api: "partial",
    db: "partial",
    web: "partial",
  });
  assert.equal(result.dbNeeded, true, "api and db need the test database");
});

test("US-QG-02 a change to a db module launches db and api, not core or web", () => {
  const result = one("app/packages/db/src/kernel/tenant.ts");
  assert.deepEqual(modes(result), { ...ALL_SKIP, db: "partial", api: "partial" });
  assert.equal(result.dbNeeded, true);
});

test("US-QG-02 a change to an api module launches api alone", () => {
  const result = one("app/packages/api/src/main.ts");
  assert.deepEqual(modes(result), { ...ALL_SKIP, api: "partial" });
});

test("US-QG-02 a Vitest, Vite, package.json or tsconfig change runs its package and its dependents in full", () => {
  assert.deepEqual(modes(one("app/packages/core/package.json")), ALL_FULL);
  assert.deepEqual(modes(one("app/packages/web/vite.config.ts")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one("app/packages/api/vitest.config.ts")), { ...ALL_SKIP, api: "full" });
  assert.deepEqual(modes(one("app/packages/db/tsconfig.json")), {
    ...ALL_SKIP,
    db: "full",
    api: "full",
  });
  assert.deepEqual(modes(one("app/packages/web/package.json")), { ...ALL_SKIP, web: "full" });
});

test("US-QG-02 a test setup file runs its package in full, as it runs before every test file", () => {
  assert.deepEqual(modes(one("app/packages/web/src/shared/testing/test-setup/test-setup.tsx")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one("app/packages/api/src/test-global-setup.ts")), {
    ...ALL_SKIP,
    api: "full",
  });
  assert.deepEqual(modes(one("app/packages/db/src/test-global-setup.ts")), {
    ...ALL_SKIP,
    db: "full",
    api: "full",
  });
});

test("US-QG-02 every setup file that a Vitest or Vite config names is a full run of its package", () => {
  let checked = 0;
  for (const pkg of PACKAGES) {
    for (const config of ["vitest.config.ts", "vite.config.ts"]) {
      const file = join(ROOT, "app/packages", pkg, config);
      let text;
      try {
        text = readFileSync(file, "utf8");
      } catch {
        continue; // this package has no such config
      }
      const names = [...text.matchAll(/(?:setupFiles|globalSetup):\s*\[([^\]]*)\]/g)].flatMap((m) =>
        [...m[1].matchAll(/["'](\.\/[^"']+)["']/g)].map((item) => item[1].slice(2)),
      );
      for (const rel of names) {
        const result = one(`app/packages/${pkg}/${rel}`);
        assert.equal(modes(result)[pkg], "full", `${pkg}/${rel} named in ${config}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked >= 3, `the config files name at least three setup files (found ${checked})`);
});

test("US-QG-02 a deleted or renamed module runs its package in full, and the dependents of a core deletion too", () => {
  assert.deepEqual(modes(one("app/packages/web/src/shared/lib/old.ts", "D")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one("app/packages/core/src/pokedex/old.ts", "D")), ALL_FULL);
});

test("US-QG-02 a file that is not a module (css, sql, html, font, svg, md) runs its package in full", () => {
  assert.deepEqual(modes(one("app/packages/web/src/styles/tokens.css")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one("app/packages/web/index.html")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one("app/packages/web/src/styles/fonts/ofl.txt")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one("app/packages/web/src/media/logo.svg")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one("app/packages/web/src/shared/notes.md")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one("app/packages/db/migrations/0042_add_table.sql")), {
    ...ALL_SKIP,
    db: "full",
    api: "full",
  });
});

test("US-QG-02 a file of db seeds runs db and api in full whatever its extension", () => {
  assert.deepEqual(modes(one("app/packages/db/seeds/species.ts")), {
    ...ALL_SKIP,
    db: "full",
    api: "full",
  });
  assert.deepEqual(modes(one("app/packages/db/seeds/species.sql")), {
    ...ALL_SKIP,
    db: "full",
    api: "full",
  });
});

test("US-QG-02 a .json file under web src is left to the import graph, a .json elsewhere in a package runs it in full", () => {
  assert.deepEqual(modes(one("app/packages/web/src/news/unreleased/2313-bulk-undo.json", "A")), {
    ...ALL_SKIP,
    web: "partial",
  });
  assert.deepEqual(modes(one("app/packages/web/src/account/views/views.de.json")), {
    ...ALL_SKIP,
    web: "partial",
  });
  assert.deepEqual(modes(one("app/packages/api/src/config.json")), { ...ALL_SKIP, api: "full" });
});

test("US-QG-02 a .d.ts file is a module, while .mts, .cjs and .jsx are not and run their package in full", () => {
  assert.deepEqual(modes(one("app/packages/core/src/types.d.ts")), {
    core: "partial",
    api: "partial",
    db: "partial",
    web: "partial",
  });
  assert.deepEqual(modes(one("app/packages/core/src/x.mts")), ALL_FULL);
  assert.deepEqual(modes(one("app/packages/web/src/x.jsx")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one("app/packages/api/src/x.cjs")), { ...ALL_SKIP, api: "full" });
});

test("US-QG-02 a .gitkeep, or a .md or .png under web .storybook, changes nothing", () => {
  for (const path of [
    "app/packages/web/src/shared/empty/.gitkeep",
    "app/packages/web/.storybook/README.md",
    "app/packages/web/.storybook/conformance-fixtures/shot.png",
  ]) {
    const result = one(path);
    assert.equal(result.nothingToRun, true, path);
    assert.deepEqual(modes(result), ALL_SKIP, path);
  }
  assert.deepEqual(modes(one("app/packages/web/.storybook/preview.tsx")), {
    ...ALL_SKIP,
    web: "partial",
  });
});

test("US-QG-02 a file that no test reads changes nothing and says so", () => {
  for (const path of [
    "docs/guides/reference/app.md",
    "app/config/lint/knip.json",
    "README.md",
    "Makefile.local",
  ]) {
    const result = one(path);
    assert.equal(result.nothingToRun, true, path);
  }
});

test("US-QG-02 the shared lock file, workspace, root package, base tsconfig, deploy and dev config and the coverage config run all four packages in full", () => {
  for (const path of [
    "app/pnpm-lock.yaml",
    "app/pnpm-workspace.yaml",
    "app/package.json",
    "app/config/project/tsconfig.base.json",
    "app/config/deploy/docker/api/Dockerfile",
    "app/config/dev/storage.compose.yaml",
    "app/tools/check/quality/coverage/coverage-config.mjs",
  ]) {
    assert.deepEqual(modes(one(path)), ALL_FULL, path);
  }
});

test("US-QG-02 a file that one package's tests read by path runs that package in full", () => {
  assert.deepEqual(modes(one("app/packages/e2e/support/display/screens.json")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one(".github/workflows/ci.yml")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one(".github/workflows/nightly.yml")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one(".github/workflows/deploy.yml")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one("docs/specs/product/08-pokedex.md")), { ...ALL_SKIP, web: "full" });
  assert.deepEqual(modes(one("docs/guides/reference/design-system.md")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one("app/tools/check/quality/console-guard/console-guard.mjs")), {
    ...ALL_SKIP,
    web: "full",
  });
  assert.deepEqual(modes(one("app/config/lint/modules.config.mjs")), {
    ...ALL_SKIP,
    db: "full",
    api: "full",
  });
  assert.deepEqual(modes(one("app/config/gates/quality-limits.json")), {
    ...ALL_SKIP,
    api: "full",
  });
});

test("US-QG-02 a tool file names make test-files and runs no package of its own", () => {
  for (const path of [
    "app/tools/dev/health-summary.mjs",
    ".claude/hooks/rules.mjs",
    "tools/lint/gitleaks.sh",
  ]) {
    const result = one(path);
    assert.equal(result.toolNote, true, path);
    assert.equal(result.nothingToRun, true, path);
  }
  const shared = one("app/tools/check/quality/coverage/coverage-config.mjs");
  assert.equal(shared.toolNote, true, "a shared tool file names make test-files too");
  assert.deepEqual(modes(shared), ALL_FULL);
  assert.equal(one("app/packages/web/src/x.ts").toolNote, false);
});

test("US-QG-02 no change at all runs nothing", () => {
  const result = plan([]);
  assert.equal(result.nothingToRun, true);
  assert.deepEqual(modes(result), ALL_SKIP);
  assert.equal(result.dbNeeded, false);
  assert.equal(result.toolNote, false);
});

test("US-QG-02 a full run of core runs its dependents in full, a full run of db only api too", () => {
  assert.deepEqual(modes(one("app/packages/core/vitest.config.ts")), ALL_FULL);
  assert.deepEqual(modes(one("app/packages/db/vitest.config.ts")), {
    ...ALL_SKIP,
    db: "full",
    api: "full",
  });
});

test("US-QG-02 the partial run uses Vitest --changed against origin/dev, and the full run is a plain vitest run", () => {
  assert.deepEqual(vitestArgs("partial"), [
    "exec",
    "vitest",
    "run",
    "--changed=origin/dev",
    "--passWithNoTests",
  ]);
  assert.deepEqual(vitestArgs("full"), ["exec", "vitest", "run"]);
});

test("US-QG-02 parseChanges reads the NUL-separated name-status of git and the untracked list, names with spaces included", () => {
  const diff =
    "M\0app/packages/web/a.ts\0D\0app/packages/core/b.ts\0M\0app/packages/web/with space.ts\0";
  const untracked = "app/packages/web/new.ts\0";
  assert.deepEqual(parseChanges(diff, untracked), [
    { status: "M", path: "app/packages/web/a.ts" },
    { status: "D", path: "app/packages/core/b.ts" },
    { status: "M", path: "app/packages/web/with space.ts" },
    { status: "A", path: "app/packages/web/new.ts" },
  ]);
  assert.deepEqual(parseChanges("", ""), []);
});

test("US-QG-02 an untracked new module counts as a change: its package runs", () => {
  const result = plan(parseChanges("", "app/packages/db/src/new-table.ts\0"));
  assert.deepEqual(modes(result), { ...ALL_SKIP, db: "partial", api: "partial" });
});

function git(cwd, args) {
  const out = spawnSync(
    "git",
    [
      "-c",
      "commit.gpgsign=false",
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.invalid",
      ...args,
    ],
    {
      cwd,
      encoding: "utf8",
    },
  );
  assert.equal(out.status, 0, `git ${args.join(" ")}: ${out.stderr}`);
  return out.stdout;
}

function scratchRepo() {
  const dir = mkdtempSync(join(tmpdir(), "test-changed-"));
  git(dir, ["init", "-q"]);
  git(dir, ["commit", "-q", "--allow-empty", "-m", "base"]);
  return dir;
}

function runCli(cwd) {
  return spawnSync(process.execPath, [CLI], { cwd, encoding: "utf8" });
}

test("US-QG-02 the target refuses to run without origin/dev: exit 2 and a message that names it", () => {
  const dir = scratchRepo();
  try {
    const out = runCli(dir);
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /origin\/dev/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("US-QG-02 with no change against origin/dev the target says nothing is to run and exits 0", () => {
  const dir = scratchRepo();
  try {
    git(dir, ["update-ref", "refs/remotes/origin/dev", "HEAD"]);
    const out = runCli(dir);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(out.stdout, /nothing to run/);
    assert.match(out.stdout, /PARTIAL RUN/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
