// Self-test of the sheet register (FX-41, US-QS-32, issue 2748): it runs the check as a command on small fixture trees, one per
// failure kind, and expects exit 1 with the code in the message; a clean tree exits 0; `--write` removes a stale baseline
// entry and sets maxEntries to the count. The fixtures are written to a temporary folder, so the real tree is not read. Run it
// with `pnpm run sheet-register`, right after the real check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const CHECK = path.join(path.dirname(fileURLToPath(import.meta.url)), "check-sheet-register.mjs");
const SRC = "packages/web/src";
const FILE = `${SRC}/feature/feature.tsx`;
const REGISTER = {
  layers: [
    { id: "new", destination: "feature", file: FILE, class: "fill-in", endsWith: "Speichern" },
  ],
  externalLinks: [],
  dynamic: [],
};
const BASELINE = { maxEntries: 0, entries: [] };
const CLEAN = {
  [FILE]: `export function F() { return <LayerSheet id="new" title="Neu">{null}</LayerSheet>; }`,
};

let scratch;
before(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-register-selftest-"));
});
after(() => {
  fs.rmSync(scratch, { recursive: true, force: true });
});

// A fixture tree: the sources, the register and the baseline in the places the check reads them.
// The register is split as in the repo (issue 2893): `layers` and `dynamic` go to config/ui/sheet-layers.json, the rest
// (`externalLinks`) to the gate file; `gate` and `ui` add keys to one file, to test a list in the wrong file.
function tree(
  name,
  { files = CLEAN, register = REGISTER, baseline = BASELINE, gate = {}, ui = {} } = {},
) {
  const root = path.join(scratch, name);
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  const gates = path.join(root, "config/gates");
  fs.mkdirSync(path.join(gates, "baselines"), { recursive: true });
  const { layers, dynamic, ...rest } = register;
  fs.writeFileSync(
    path.join(gates, "sheet-register.json"),
    JSON.stringify({ ...rest, ...gate }, null, 2),
  );
  fs.mkdirSync(path.join(root, "config/ui"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "config/ui/sheet-layers.json"),
    JSON.stringify({ layers, dynamic, ...ui }, null, 2),
  );
  fs.writeFileSync(
    path.join(gates, "baselines/sheet-register-baseline.json"),
    JSON.stringify(baseline, null, 2),
  );
  return root;
}

function check(root, args = []) {
  return spawnSync(process.execPath, [CHECK, "--root", root, ...args], { encoding: "utf8" });
}

// The check of a fixture that must fail: exit 1, and the message names the code.
function failsWith(name, code, options) {
  const result = check(tree(name, options));
  assert.equal(result.status, 1, `${name}: ${result.stdout}${result.stderr}`);
  assert.ok(result.stderr.includes(`${code} `), result.stderr);
}

describe("US-QS-32 sheet register self-test: the check as a command, the task sheets", () => {
  it("US-QS-32 a clean fixture exits 0 and prints the counts", () => {
    const result = check(tree("clean"));
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^sheet-register: 1 task\(s\) in the register, 0 read layer/);
  });

  it("US-QS-32 SR-1 an id that no entry names fails with its file and line", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="zz" title="Z">{null}</LayerSheet>; }`,
    };
    failsWith("sr1", "SR-1", { files });
    const result = check(tree("sr1-line", { files }));
    assert.match(result.stderr, new RegExp(`SR-1 ${FILE}:1: layer \`zz\``));
  });

  it("US-QS-32 SR-2 an id that cannot be read statically fails with its file and line", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id={window.location.hash} title="P">{null}</LayerSheet>; }`,
    };
    failsWith("sr2", "SR-2", { files });
  });

  it("US-QS-32 SR-3 a task sheet that renders a LayerOpener fails (SG-NAV-05)", () => {
    const files = {
      [FILE]: `export function F() { return <LayerSheet id="new" title="N"><LayerOpener id="old">x</LayerOpener></LayerSheet>; }\nexport function G() { return <LayerSheet id="old" title="A">{null}</LayerSheet>; }`,
    };
    failsWith("sr3", "SR-3", {
      files,
      baseline: {
        maxEntries: 1,
        entries: [{ kind: "layer", id: "old", file: FILE, step: "account" }],
      },
    });
  });

  it("US-QS-32 SR-4 a photo that opens in a new tab fails (F-0045)", () => {
    const files = {
      [FILE]: `export function F({ state }) { return <><LayerSheet id="new" title="N">{null}</LayerSheet><a href={state} target="_blank"><img src={state} alt="x" /></a></>; }`,
    };
    failsWith("sr4", "SR-4", { files });
  });

  it("US-QS-32 SR-5 an external link whose file is not listed fails", () => {
    const files = {
      [FILE]: `export function F() { return <><LayerSheet id="new" title="N">{null}</LayerSheet><a href="https://example.org/source" target="_blank">x</a></>; }`,
    };
    failsWith("sr5", "SR-5", { files });
  });
});

describe("US-QS-32 sheet register self-test: the check as a command, the lists and the baseline", () => {
  it("US-QS-32 SR-6 a baseline whose maxEntries is not its count fails (it only shrinks)", () => {
    failsWith("sr6", "SR-6", { baseline: { maxEntries: 2, entries: [] } });
  });

  it("US-QS-32 SR-7 a baseline entry that no sheet renders fails as stale", () => {
    const baseline = {
      maxEntries: 1,
      entries: [{ kind: "layer", id: "gone", file: FILE, step: "account" }],
    };
    failsWith("sr7", "SR-7", { baseline });
  });

  it("US-QS-32 SR-8 a register entry without its sheet fails as stale", () => {
    const files = { [FILE]: `export function F() { return <p />; }` };
    failsWith("sr8", "SR-8", { files });
  });

  it("US-QS-32 SR-9 a read layer in the register fails: read layers belong in the baseline", () => {
    const register = { ...REGISTER, layers: [{ ...REGISTER.layers[0], class: "read" }] };
    failsWith("sr9", "SR-9", { register });
  });

  it("US-QG-07 SR-9 a list in the wrong file fails: externalLinks stays in the gate file (issue 2893)", () => {
    failsWith("sr9-links-in-ui", "SR-9", { ui: { externalLinks: [] } });
    failsWith("sr9-layers-in-gate", "SR-9", { gate: { layers: [] } });
  });

  it("US-QS-32 SR-10 an entry listed twice fails", () => {
    const register = { ...REGISTER, layers: [REGISTER.layers[0], REGISTER.layers[0]] };
    failsWith("sr10", "SR-10", { register });
  });

  it("US-QS-32 --write removes the stale baseline entries and sets maxEntries to the count", () => {
    const files = {
      [FILE]: `export function F() { return <><LayerSheet id="new" title="N">{null}</LayerSheet><LayerSheet id="info" title="I">{null}</LayerSheet></>; }`,
    };
    const baseline = {
      maxEntries: 2,
      entries: [
        { kind: "layer", id: "info", file: FILE, step: "account" },
        { kind: "layer", id: "gone", file: FILE, step: "account" },
      ],
    };
    const root = tree("write", { files, baseline });
    const result = check(root, ["--write"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const written = JSON.parse(
      fs.readFileSync(
        path.join(root, "config/gates/baselines/sheet-register-baseline.json"),
        "utf8",
      ),
    );
    assert.equal(written.maxEntries, 1);
    assert.deepEqual(
      written.entries.map((e) => e.id),
      ["info"],
    );
  });
});
