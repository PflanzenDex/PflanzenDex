// US-QG-02 (issue 2670): the paths a nightly fix may change. Gate files and the fixer's own code are refused.
import test from "node:test";
import assert from "node:assert/strict";
import { checkPaths, refusalFor } from "./gate-check.mjs";

test("US-QG-02: a gate file is refused, whatever the fixer's job", () => {
  assert.equal(refusalFor("Makefile"), "gate-file");
  assert.equal(refusalFor(".githooks/pre-push"), "gate-file");
  assert.equal(refusalFor("app/config/lint/knip.json"), "gate-file");
  assert.equal(refusalFor(".github/workflows/nightly.yml"), "gate-file");
});

test("US-QG-02: the workflows folder, the agent settings and the fixer's own code are forbidden paths", () => {
  assert.equal(refusalFor(".github/nightly-fixer/prompt.md"), "forbidden-path");
  assert.equal(refusalFor(".github/ISSUE_TEMPLATE/bug.yml"), "forbidden-path");
  assert.equal(refusalFor("app/tools/workflow/nightly-fixer/publish.mjs"), "forbidden-path");
});

test("US-QG-02: a secret-named file and a path that leaves the repository are refused", () => {
  assert.equal(refusalFor(".env"), "secret-path");
  assert.equal(refusalFor("app/.env.local"), "secret-path");
  assert.equal(refusalFor("../etc/passwd"), "unsafe-path");
  assert.equal(refusalFor("/etc/passwd"), "unsafe-path");
  assert.equal(refusalFor("app//x.ts"), "unsafe-path");
});

test("US-QG-02: an ordinary product file and a doc are allowed", () => {
  assert.equal(refusalFor("app/packages/web/src/features/lists/object-row.tsx"), null);
  assert.equal(refusalFor("docs/guides/operations/nightly-fixer.md"), null);
});

test("US-QG-02: checkPaths names every refused path with its reason", () => {
  const result = checkPaths(["app/packages/web/src/a.ts", "Makefile", ".github/x.md"]);
  assert.equal(result.allowed, false);
  assert.deepEqual(result.refused, [
    { path: "Makefile", reason: "gate-file" },
    { path: ".github/x.md", reason: "forbidden-path" },
  ]);
});

test("US-QG-02: the gate check ignores case, and refuses the repository's config files anywhere", () => {
  assert.equal(refusalFor("MAKEFILE"), "gate-file");
  assert.equal(refusalFor("claude.md"), "gate-file");
  assert.equal(refusalFor(".GitHub/workflows/nightly.yml"), "gate-file");
  assert.equal(refusalFor(".GitHub/nightly-fixer/prompt.md"), "forbidden-path");
  assert.equal(refusalFor("app/.ENV"), "secret-path");
  for (const name of [
    ".gitattributes",
    ".gitmodules",
    ".lfsconfig",
    ".npmrc",
    ".pnpmfile.cjs",
    ".mcp.json",
  ]) {
    assert.equal(refusalFor(`app/packages/web/${name}`), "forbidden-path", name);
    assert.equal(refusalFor(name.toUpperCase()), "forbidden-path", name);
  }
});
