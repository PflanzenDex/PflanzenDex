import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import {
  RESULTS_ENV,
  eslintCacheFile,
  eslintCacheKey,
  inDirs,
  rulesDigest,
  sharedFindings,
  splitPass,
} from "./eslint-shared.mjs";
import { METRIC_RULES } from "./check-baseline.mjs";
import { RULES as CONSTANT_RULES } from "../../code/constants/check-constants.mjs";
import { RULE as UI_TEXT_RULE } from "../../code/ui-text/check-ui-text.mjs";

const APP_DIR = fileURLToPath(new URL("../../../../", import.meta.url));
const CHECKS = {
  baseline: "tools/check/quality/gates/check-baseline.mjs",
  constants: "tools/check/code/constants/check-constants.mjs",
  "ui-text": "tools/check/code/ui-text/check-ui-text.mjs",
};
const RULES = [...METRIC_RULES, ...Object.values(CONSTANT_RULES), UI_TEXT_RULE];

// Runs one check as `pnpm run <check>` does, with the shared pass named by `resultsFile` (no ESLint run inside).
function runCheck(name, resultsFile) {
  return spawnSync(process.execPath, [CHECKS[name]], {
    cwd: APP_DIR,
    encoding: "utf8",
    env: { ...process.env, [RESULTS_ENV]: resultsFile },
  });
}

function withTempDir(test) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eslint-shared-"));
  try {
    test(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function writeShared(dir, files) {
  const file = path.join(dir, "eslint-shared.json");
  fs.writeFileSync(file, JSON.stringify({ rules: RULES, files }));
  return file;
}

describe("US-QG-01 shared ESLint pass", () => {
  it("a finding of each of the three checks is caught through the shared pass (FR-QG-17, FR-QG-12, FR-QG-26)", () =>
    withTempDir((dir) => {
      const file = writeShared(dir, [
        {
          file: "packages/core/src/fixture.ts",
          messages: [
            {
              ruleId: "complexity",
              message: "Function 'build' has a complexity of 20. Maximum allowed is 15.",
              line: 3,
            },
            { ruleId: "constants/no-magic-number", message: "No magic number: 42.", line: 5 },
          ],
        },
        {
          file: "packages/web/src/fixture.tsx",
          messages: [{ ruleId: UI_TEXT_RULE, message: "Literal UI text", line: 2 }],
        },
      ]);

      const baseline = runCheck("baseline", file);
      assert.equal(baseline.status, 1, baseline.stderr);
      assert.match(baseline.stderr, /BL-1 packages\/core\/src\/fixture\.ts build: complexity = 20/);

      const constants = runCheck("constants", file);
      assert.equal(constants.status, 1, constants.stderr);
      assert.match(constants.stderr, /CN-1 packages\/core\/src\/fixture\.ts: 1 numbers/);

      const uiText = runCheck("ui-text", file);
      assert.equal(uiText.status, 1, uiText.stderr);
      assert.match(uiText.stderr, /UT-1 packages\/web\/src\/fixture\.tsx: 1 literal UI text/);
    }));

  it("a missing shared results file fails every check, it never passes them", () =>
    withTempDir((dir) => {
      const missing = path.join(dir, "not-written.json");
      for (const name of Object.keys(CHECKS)) {
        const run = runCheck(name, missing);
        assert.equal(run.status, 1, name);
        assert.match(run.stderr, /did not write/, name);
      }
    }));

  it("a check reads only the files under its own directories", () =>
    withTempDir((dir) => {
      const file = writeShared(dir, [
        {
          file: "tools/only-here.mjs",
          messages: [{ ruleId: CONSTANT_RULES.numbers, message: "x", line: 1 }],
        },
      ]);
      const run = runCheck("constants", file);
      assert.doesNotMatch(run.stderr, /only-here/);
    }));

  it("sharedFindings keeps the files under the given directories and the given rules", () => {
    const data = {
      rules: ["a", "b"],
      files: [
        {
          file: "packages/x/y.ts",
          messages: [
            { ruleId: "a", message: "m", line: 1 },
            { ruleId: "b", message: "n", line: 2 },
          ],
        },
        { file: "tools/z.mjs", messages: [{ ruleId: "a", message: "m", line: 1 }] },
      ],
    };
    assert.deepEqual(sharedFindings(data, { dirs: ["packages/x"], rules: ["a"] }), [
      { file: "packages/x/y.ts", messages: [{ ruleId: "a", message: "m", line: 1 }] },
    ]);
  });

  it("sharedFindings refuses a rule the shared pass did not run, instead of returning nothing", () => {
    assert.throws(
      () => sharedFindings({ rules: ["a"], files: [] }, { dirs: ["."], rules: ["a", "c"] }),
      /did not run: c/,
    );
  });

  it("inDirs matches whole path segments and treats '.' as the whole app", () => {
    assert.equal(inDirs("packages/web/src/a.tsx", ["packages/web/src"]), true);
    assert.equal(inDirs("packages/web/src2/a.tsx", ["packages/web/src"]), false);
    assert.equal(inDirs("tools/a.mjs", ["."]), true);
  });
});

// The inputs of the ESLint cache key (issue 1608) in a small app folder: the config, the lock file, the rule code, the
// rule filter of the shared pass, the lint config, core's source and config/gates. The web source is not one of them.
const KEYED_FILES = {
  "eslint.config.js": "export default [];\n",
  "pnpm-lock.yaml": "{}\n",
  "tools/check/code/rule.mjs": "export const rule = 1;\n",
  "tools/check/quality/gates/filter.mjs": "export const filter = 1;\n",
  "config/lint/layout.config.mjs": "export default {};\n",
  "config/gates/quality-limits.json": '{ "default": { "maxLines": 200 } }\n',
  "config/gates/baselines/quality-baseline.json": "{}\n",
  "packages/core/src/enum.ts": 'export const X = ["a"] as const;\n',
};

function writeKeyedApp(dir) {
  for (const [name, text] of Object.entries(KEYED_FILES)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
}

describe("US-QG-01 ESLint cache key and file", () => {
  it("a change in the config, the lock file, the rule code, the rule filter or core's source changes the key", () =>
    withTempDir((dir) => {
      writeKeyedApp(dir);
      const before = eslintCacheKey(dir);
      for (const name of Object.keys(KEYED_FILES)) {
        const file = path.join(dir, name);
        const text = fs.readFileSync(file, "utf8");
        fs.writeFileSync(file, `${text}// changed\n`);
        assert.notEqual(eslintCacheKey(dir), before, name);
        fs.writeFileSync(file, text);
        assert.equal(eslintCacheKey(dir), before, `${name} restored`);
      }
    }));

  it("US-QG-01 (issue 1608): a change in a file under config/gates changes the key, also in a new file of its subfolder", () =>
    withTempDir((dir) => {
      writeKeyedApp(dir);
      const before = eslintCacheKey(dir);
      fs.writeFileSync(
        path.join(dir, "config/gates/quality-limits.json"),
        '{ "default": { "maxLines": 201 } }\n',
      );
      const limits = eslintCacheKey(dir);
      assert.notEqual(limits, before);
      fs.writeFileSync(path.join(dir, "config/gates/baselines/new-baseline.json"), "{}\n");
      assert.notEqual(eslintCacheKey(dir), limits);
    }));

  it("a file outside the keyed inputs, such as web source, leaves the key alone", () =>
    withTempDir((dir) => {
      writeKeyedApp(dir);
      const before = eslintCacheKey(dir);
      fs.mkdirSync(path.join(dir, "packages/web/src"), { recursive: true });
      fs.writeFileSync(path.join(dir, "packages/web/src/a.tsx"), "export {};\n");
      assert.equal(eslintCacheKey(dir), before);
    }));

  it("FR-QG-12 (issue 1685): eslintCacheFile names the shared cache of its rule set and removes the caches of an older key only", () =>
    withTempDir((dir) => {
      writeKeyedApp(dir);
      const folder = path.join(dir, ".cache", "gates");
      fs.mkdirSync(folder, { recursive: true });
      const key = eslintCacheKey(dir);
      const old = `eslint-shared-${"0".repeat(64)}-${"a".repeat(16)}.json`;
      const oldWithoutRules = `eslint-shared-${"0".repeat(64)}.json`;
      const otherKind = `eslint-lint-${"0".repeat(64)}.json`;
      const otherRules = `eslint-shared-${key}-${"b".repeat(16)}.json`;
      const passResults = "eslint-shared-4242.json";
      for (const name of [old, oldWithoutRules, otherKind, otherRules, passResults])
        fs.writeFileSync(path.join(folder, name), "{}");
      assert.equal(
        eslintCacheFile("shared", dir, ["t/no-foo"]),
        `.cache/gates/eslint-shared-${key}-${rulesDigest(["t/no-foo"])}.json`,
      );
      assert.equal(fs.existsSync(path.join(folder, old)), false);
      assert.equal(fs.existsSync(path.join(folder, oldWithoutRules)), false);
      assert.equal(fs.existsSync(path.join(folder, otherKind)), true);
      assert.equal(fs.existsSync(path.join(folder, otherRules)), true);
      assert.equal(fs.existsSync(path.join(folder, passResults)), true);
    }));

  it("FR-QG-12 (issue 1685): two rule sets get two cache files, the same rule set in another order gets the same file", () =>
    withTempDir((dir) => {
      writeKeyedApp(dir);
      const both = eslintCacheFile("shared", dir, ["t/no-foo", "t/no-bar"]);
      const one = eslintCacheFile("shared", dir, ["t/no-foo"]);
      assert.notEqual(one, both);
      assert.equal(eslintCacheFile("shared", dir, ["t/no-bar", "t/no-foo"]), both);
      // The full pass keeps its file when a single check of the same key names another rule set.
      fs.writeFileSync(path.join(dir, both), "{}");
      assert.equal(eslintCacheFile("shared", dir, ["t/no-foo"]), one);
      assert.equal(fs.existsSync(path.join(dir, both)), true);
    }));

  it("FR-QG-12 (issue 1685): a shared cache file without the rule set of its run is refused", () =>
    withTempDir((dir) => {
      writeKeyedApp(dir);
      assert.throws(() => eslintCacheFile("shared", dir), /rule set/);
    }));

  it("FR-QG-12 (issue 1685): the lint cache file is named by its key alone, as before", () =>
    withTempDir((dir) => {
      writeKeyedApp(dir);
      assert.equal(
        eslintCacheFile("lint", dir),
        `.cache/gates/eslint-lint-${eslintCacheKey(dir)}.json`,
      );
    }));

  it("`--cache-file lint` prints the lint cache file of this checkout", () => {
    const run = spawnSync(
      process.execPath,
      ["tools/check/quality/gates/eslint-shared.mjs", "--cache-file", "lint"],
      {
        cwd: APP_DIR,
        encoding: "utf8",
      },
    );
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^\.cache\/gates\/eslint-lint-[0-9a-f]{64}\.json\n$/);
  });

  it("a real ESLint run with the cache reports the finding on the first run and on the cached run", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eslint-cache-"));
    try {
      fs.writeFileSync(path.join(dir, "a.js"), "foo();\n");
      const cacheLocation = path.join(dir, "cache.json");
      const plugin = {
        rules: {
          "no-foo": {
            create: (context) => ({
              Identifier(node) {
                if (node.name === "foo") context.report({ node, message: "no foo" });
              },
            }),
          },
        },
      };
      const lint = async () => {
        const eslint = new ESLint({
          cwd: dir,
          overrideConfigFile: true,
          overrideConfig: [
            { files: ["**/*.js"], plugins: { t: plugin }, rules: { "t/no-foo": "error" } },
          ],
          cache: true,
          cacheStrategy: "content",
          cacheLocation,
        });
        const [result] = await eslint.lintFiles(["a.js"]);
        return result.messages.map((m) => m.message);
      };
      assert.deepEqual(await lint(), ["no foo"]);
      assert.equal(fs.existsSync(cacheLocation), true);
      assert.deepEqual(await lint(), ["no foo"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("FR-QG-12 (issue 1685): a run with another rule set does not answer from the cache of an earlier run", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eslint-cache-"));
    try {
      writeKeyedApp(dir);
      fs.writeFileSync(path.join(dir, "a.js"), "foo();\nbar();\n");
      const plugin = {
        rules: {
          "no-foo": {
            create: (context) => ({
              Identifier(node) {
                if (node.name === "foo") context.report({ node, message: "no foo" });
              },
            }),
          },
          "no-bar": {
            create: (context) => ({
              Identifier(node) {
                if (node.name === "bar") context.report({ node, message: "no bar" });
              },
            }),
          },
        },
      };
      // One run as lintWithoutBaselines does it: the rule filter, the cache, the cache file of its rule set.
      const lint = async (ruleIds) => {
        const eslint = new ESLint({
          cwd: dir,
          overrideConfigFile: true,
          overrideConfig: [
            {
              files: ["**/*.js"],
              plugins: { t: plugin },
              rules: { "t/no-foo": "error", "t/no-bar": "error" },
            },
          ],
          ruleFilter: ({ ruleId }) => ruleIds.includes(ruleId),
          cache: true,
          cacheStrategy: "content",
          cacheLocation: path.join(dir, eslintCacheFile("shared", dir, ruleIds)),
        });
        const [result] = await eslint.lintFiles(["a.js"]);
        return result.messages.map((m) => m.message);
      };
      assert.deepEqual(await lint(["t/no-bar"]), ["no bar"]);
      assert.deepEqual(await lint(["t/no-foo"]), ["no foo"]);
      assert.deepEqual(await lint(["t/no-bar"]), ["no bar"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Issue 2921: one ESLint pass gives the findings of the three checks and the verdict of `lint`.
const msg = (ruleId, severity = 2, line = 1) => ({
  ruleId,
  message: "m",
  line,
  column: 1,
  severity,
});
const SHARED = ["complexity", "ui-text/no-literal-text"];
const HOOKS = "react-hooks/exhaustive-deps";

describe("US-QG-01 one ESLint pass for lint and the checks (issue 2921)", () => {
  it("US-QG-01: the shared-rule messages go to the checks, never to the lint verdict", () => {
    const pass = splitPass(
      [{ file: "a.ts", messages: [msg("complexity"), msg("ui-text/no-literal-text")] }],
      {
        sharedRules: SHARED,
        suppressions: {},
      },
    );
    assert.deepEqual(pass.shared, [
      { file: "a.ts", messages: [msg("complexity"), msg("ui-text/no-literal-text")] },
    ]);
    assert.deepEqual(pass.failures, []);
  });

  it("US-QG-01: an error of another rule and a parse error fail; a warning does not", () => {
    const pass = splitPass(
      [{ file: "a.ts", messages: [msg("no-unused-vars"), msg(null), msg("max-lines", 1)] }],
      { sharedRules: SHARED, suppressions: {} },
    );
    assert.deepEqual(
      pass.failures.map((m) => m.ruleId),
      ["no-unused-vars", null],
    );
    assert.deepEqual(
      pass.warnings.map((m) => m.ruleId),
      ["max-lines"],
    );
    assert.deepEqual(pass.shared, []);
  });

  it("US-QG-01: a suppression covers a rule up to its count, as eslint --suppressions-location does", () => {
    const suppressions = { "a.ts": { [HOOKS]: { count: 2 } } };
    const within = splitPass([{ file: "a.ts", messages: [msg(HOOKS), msg(HOOKS, 2, 2)] }], {
      sharedRules: SHARED,
      suppressions,
    });
    assert.deepEqual(within.failures, []);
    assert.deepEqual(within.unused, []);
    const over = splitPass(
      [{ file: "a.ts", messages: [msg(HOOKS), msg(HOOKS, 2, 2), msg(HOOKS, 2, 3)] }],
      { sharedRules: SHARED, suppressions },
    );
    assert.equal(over.failures.length, 3);
  });

  it("US-QG-01: a suppression that no error uses any more fails as unused", () => {
    const suppressions = { "a.ts": { [HOOKS]: { count: 2 }, "no-console": { count: 1 } } };
    const pass = splitPass([{ file: "a.ts", messages: [msg(HOOKS)] }], {
      sharedRules: SHARED,
      suppressions,
    });
    assert.deepEqual(pass.failures, []);
    assert.deepEqual(pass.unused, [
      { file: "a.ts", rule: HOOKS, count: 1 },
      { file: "a.ts", rule: "no-console", count: 1 },
    ]);
  });

  it("US-QG-01: a clean file still has its unused suppressions found; a file the pass did not lint has none", () => {
    const clean = splitPass([{ file: "a.ts", messages: [] }], {
      sharedRules: SHARED,
      suppressions: { "a.ts": { [HOOKS]: { count: 1 } } },
    });
    assert.deepEqual(clean.unused, [{ file: "a.ts", rule: HOOKS, count: 1 }]);
    const pass = splitPass([{ file: "b.ts", messages: [msg("no-unused-vars")] }], {
      sharedRules: SHARED,
      suppressions: { "a.ts": { [HOOKS]: { count: 1 } } },
    });
    assert.equal(pass.failures.length, 1);
    assert.deepEqual(pass.unused, []);
  });
});
