import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint, RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import plugin, { RULE, handSetDistances } from "./eslint-layout-distances.mjs";
import { splitPass } from "../../quality/gates/eslint-shared.mjs";

const APP_DIR = fileURLToPath(new URL("../../../../", import.meta.url));
const SUPPRESSIONS = path.join(APP_DIR, "config/gates/baselines/hooks-baseline.json");
const PAGE = "packages/web/src/collection/page.tsx";
const languageOptions = {
  parser: tseslint.parser,
  parserOptions: { ecmaFeatures: { jsx: true } },
};

const found = (...tokens) => tokens.map((token) => ({ messageId: "distance", data: { token } }));
const bad = (code, ...tokens) => ({ code, errors: found(...tokens) });
const page = (...tokens) =>
  `export const Page = () => <div>${tokens.map((t) => `<div className="${t}" />`).join("")}</div>;\n`;

describe("US-QS-15 layout/no-hand-set-distance (issue 3121)", () => {
  it("reports distances between blocks, also in constants, cn() and templates", () => {
    new RuleTester({ languageOptions }).run(RULE, plugin.rules["no-hand-set-distance"], {
      valid: [
        'const id = "gap-note mt-auto";',
        'const a = <p id="gap-4" aria-label="mt-2 gap-2" />;',
        'const a = <div className="p-4 px-2 pt-1 mt-0 mb-auto mx-4 -ml-3" />;',
        'const a = <Button className="flex items-center gap-2" />;',
        'const a = <span className="inline-flex items-center gap-1" />;',
        'const a = "A page has no margin, gap or space-y here.";',
      ],
      invalid: [
        bad('const a = <div className="flex flex-col gap-4" />;', "gap-4"),
        bad('const a = <div className="sm:!-mt-2" />;', "sm:!-mt-2"),
        bad('const a = <div className="[margin-top:3px]" />;', "[margin-top:3px]"),
        bad('export const ROW = "flex flex-wrap gap-2";', "gap-2"),
        bad('const a = <div className={cn("grid", open && "gap-3")} />;', "gap-3"),
        bad("const a = <div className={`space-y-1 ${x}`} />;", "space-y-1"),
        bad('const a = <Button className="mt-2" />;', "mt-2"),
        bad('const a = <label className="flex flex-col gap-1" />;', "gap-1"),
        bad('const a = <span className="inline-flex flex-wrap gap-2" />;', "gap-2"),
      ],
    });
  });

  it("names every part an agent can take instead", () => {
    const { distance } = plugin.rules["no-hand-set-distance"].meta.messages;
    const parts =
      "PageSections Section Stack ControlRow TextPair MetaLine Columns GroupedList layout-parts.md";
    for (const part of parts.split(" ")) assert.ok(distance.includes(part), part);
    assert.deepEqual(handSetDistances("flex gap-2"), ["gap-2"]);
  });

  it("runs on pages, not on shared parts, tests or stories", async () => {
    const eslint = new ESLint({ cwd: APP_DIR });
    const severity = async (file) => (await eslint.calculateConfigForFile(file)).rules[RULE]?.[0];
    assert.equal(await severity(PAGE), 2);
    const free = "shared/patterns/a.tsx collection/a.test.tsx collection/a.stories.tsx";
    for (const file of free.split(" "))
      assert.equal(await severity(`packages/web/src/${file}`), undefined, file);
  });
});

// The four cases of the work list, as `make gates` decides them: the real rule on a page source, then splitPass with the
// entry that the list holds for the file.
describe("US-QS-15 the work list of hand-set distances only shrinks (issue 3121)", () => {
  const lint = async (code) => {
    const eslint = new ESLint({
      cwd: APP_DIR,
      overrideConfigFile: true,
      overrideConfig: [
        { files: ["**/*.tsx"], languageOptions },
        { files: ["**/*.tsx"], plugins: { layout: plugin }, rules: { [RULE]: "error" } },
      ],
    });
    const [result] = await eslint.lintText(code, { filePath: path.join(APP_DIR, PAGE) });
    return [{ file: PAGE, messages: result.messages }];
  };
  const verdict = async (code, listed) => {
    const suppressions = listed ? { [PAGE]: { [RULE]: { count: listed } } } : {};
    const { failures, unused } = splitPass(await lint(code), { sharedRules: [], suppressions });
    return { failures: failures.length, unused: unused.map((u) => u.count) };
  };

  it("passes a listed file with exactly its count", async () => {
    assert.deepEqual(await verdict(page("mt-2", "mb-2"), 2), { failures: 0, unused: [] });
  });

  it("1: fails a new distance in a file that the list does not name", async () => {
    assert.deepEqual(await verdict(page("mt-2")), { failures: 1, unused: [] });
  });

  it("2: fails one more distance in a listed file", async () => {
    assert.deepEqual(await verdict(page("mt-2", "mb-2", "mt-4"), 2), { failures: 3, unused: [] });
  });

  it("3: fails a listed file with fewer distances until its count is lowered", async () => {
    assert.deepEqual(await verdict(page("mt-2"), 2), { failures: 0, unused: [1] });
  });

  it("4: fails a listed file without distances until it leaves the list", async () => {
    assert.deepEqual(await verdict(page("p-2"), 2), { failures: 0, unused: [2] });
  });

  it("lists only files that exist, so a moved or deleted file leaves no free allowance", () => {
    const listed = Object.entries(JSON.parse(fs.readFileSync(SUPPRESSIONS, "utf8")));
    const gone = listed
      .filter(([file, rules]) => rules[RULE] && !fs.existsSync(path.join(APP_DIR, file)))
      .map(([file]) => file);
    assert.deepEqual(gone, []);
  });
});
