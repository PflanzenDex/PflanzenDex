// Self-test of the QG-U5 visual regression (US-QS-07): with a fixture story it proves that two runs on an unchanged
// tree produce identical pictures, and that a padding change of 4 px fails the comparison and leaves a diff image.
// It needs Docker, so it is not part of `pnpm test`; `pnpm run ds-snapshots` runs it right after the real check.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { expectedBaselines, expectedPageBaselines } from "./ds-snapshots.lib.mjs";
import { resultsDir, runCatalog, scratchDir } from "./ds-snapshots.mjs";

// Under app/.cache, not os.tmpdir(): the fixture folders are mounted into the container (issue 2286).
const tmp = scratchDir("ds-snapshots-selftest-");
// The fixture folder is removed after the file, also when a test fails (#1278).
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// app/.cache, the scratch root of the check (issue 2286): the catalog and the staging folders live in it.
const cacheRoot = path.dirname(resultsDir);
const stagingDirs = () =>
  fs.existsSync(cacheRoot)
    ? fs.readdirSync(cacheRoot).filter((f) => f.startsWith("ds-snapshots-staging-"))
    : [];
const dirs = (name) => ({
  snapshotDir: path.join(tmp, name, "baselines"),
  pageSnapshotDir: path.join(tmp, name, "page-baselines"),
  outputDir: path.join(tmp, name, "results"),
});
const hashes = (dir) =>
  Object.fromEntries(
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".png"))
      .map((f) => [
        f,
        createHash("sha256")
          .update(fs.readFileSync(path.join(dir, f)))
          .digest("hex"),
      ]),
  );
// Stands in for docker when a run must fail: the image is there, and every other command exits 1 like a failing `docker run`.
const failingDocker = path.join(tmp, "failing-docker");
fs.writeFileSync(failingDocker, '#!/bin/sh\n[ "$1" = image ]\n', { mode: 0o755 });
const find = (dir, suffix) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { recursive: true })
        .filter((f) => String(f).endsWith(suffix))
        .map(String)
    : [];

// The baselines of the unchanged tree: the first test writes them, the later ones compare with `a`.
const a = dirs("a");
const b = dirs("b");

describe("QG-U5 · US-QS-07 · visual regression catches", () => {
  it("QG-U5 · US-QS-07 · two runs on an unchanged tree produce identical screenshots", () => {
    assert.equal(runCatalog({ fixtures: true, update: true, ...a }).status, 0);
    assert.equal(runCatalog({ fixtures: true, update: true, ...b }).status, 0);
    const first = hashes(a.snapshotDir);
    assert.deepEqual(Object.keys(first).sort(), [
      "ds-snapshot-fixture-padding--default--dark.png",
      "ds-snapshot-fixture-padding--default--light.png",
    ]);
    assert.deepEqual(hashes(b.snapshotDir), first);
  });

  it("QG-U5 · FR-QG-27 · two runs on an unchanged tree produce identical page screenshots at all five sizes", () => {
    const first = hashes(a.pageSnapshotDir);
    assert.deepEqual(
      Object.keys(first).sort(),
      expectedPageBaselines(["ds-snapshot-fixture-page--default"]).sort(),
    );
    assert.deepEqual(hashes(b.pageSnapshotDir), first);
    assert.equal(
      new Set(Object.values(first)).size > 5,
      true,
      "sizes must render different pictures",
    );
  });

  it("QG-U5 · US-QS-07 · the unchanged tree passes the comparison", () => {
    const r = runCatalog({ fixtures: true, ...a, outputDir: b.outputDir });
    assert.equal(r.status, 0);
    assert.deepEqual(r.findings, []);
  });

  it("QG-U5 · US-QS-07 · a primitive whose padding changes by 4 px fails and the diff image is written", () => {
    const out = dirs("c").outputDir;
    const r = runCatalog({
      fixtures: true,
      ...a,
      outputDir: out,
      storyArgs: "padding:16", // the fixture's default is 12
    });
    assert.notEqual(r.status, 0);
    assert.ok(find(out, "-diff.png").length > 0, `no diff image in ${out}`);
    // The page fixture takes the same arg: its pictures differ at a page size too (FR-QG-27) and leave a diff.
    assert.ok(
      find(out, "-diff.png").some((f) => /fixture-page.*\d+x\d+/.test(f)),
      `no page diff image in ${out}`,
    );
  });

  it("QG-U5 · US-QS-07 · a missing baseline is reported", () => {
    const r = runCatalog({
      fixtures: true,
      snapshotDir: path.join(tmp, "empty"),
      pageSnapshotDir: path.join(tmp, "empty-pages"),
      outputDir: b.outputDir,
    });
    assert.notEqual(r.status, 0);
    assert.equal(r.findings.length, 2 + 10); // the new page without baselines fails (FR-QG-27)
  });
});

describe("QG-U5 · US-QG-02 · loading placeholders of a page (#3411)", () => {
  it("QG-U5 · US-QG-02 · a page whose placeholders go late is pictured with its content (#3411)", () => {
    const out = dirs("late").outputDir;
    const r = runCatalog({ fixtures: true, ...a, outputDir: out, storyArgs: "loading:late" });
    assert.equal(r.status, 0);
  });

  it("QG-U5 · US-QG-02 · placeholders that stay fail the check, which names the picture and the reason (#3411)", () => {
    const out = dirs("stuck").outputDir;
    const r = runCatalog({ fixtures: true, ...a, outputDir: out, storyArgs: "loading:stuck" });
    assert.notEqual(r.status, 0);
    const reports = find(out, "error-context.md").map((f) =>
      fs.readFileSync(path.join(out, f), "utf8"),
    );
    for (const scheme of ["light", "dark"]) {
      const picture = `ds-snapshot-fixture-page--default--360x640--${scheme}.png`;
      assert.ok(
        reports.some((text) => text.includes(`${picture}: loading placeholders still show after`)),
        `no report names ${picture} and the reason`,
      );
    }
    assert.deepEqual(find(out, "-diff.png"), [], "no picture of the placeholders is compared");
  });

  it("QG-U5 · US-QG-02 · a page state that shows its loading state on purpose is still pictured (#3411)", () => {
    const shown = dirs("shown");
    const r = runCatalog({ fixtures: true, update: true, ...shown, storyArgs: "loading:shown" });
    assert.equal(r.status, 0);
    const pictures = hashes(shown.pageSnapshotDir);
    const names = expectedPageBaselines(["ds-snapshot-fixture-page--default"]);
    assert.deepEqual(Object.keys(pictures).sort(), names.sort());
    const loaded = hashes(a.pageSnapshotDir);
    for (const name of names) assert.notEqual(pictures[name], loaded[name], name);
  });
});

describe("QG-U5 · US-QS-07 · the catalog and a failed update (#2286)", () => {
  it("QG-U5 · US-QS-07 · the catalog is built under app/.cache, which Docker can mount on every host (#2286)", () => {
    // failingDocker stands in for the container run; only the catalog build is under test here.
    const r = runCatalog({ fixtures: true, docker: failingDocker, ...dirs("location") });
    assert.ok(r.catalog, "runCatalog returns the catalog it built");
    assert.ok(
      path.resolve(r.catalog).startsWith(cacheRoot + path.sep),
      `${r.catalog} is outside ${cacheRoot}`,
    );
  });

  it("QG-U5 · US-QS-07 · a failed --update leaves the baselines untouched (#2286)", () => {
    // The baselines are written here, not copied from the first test: its screenshots need a working container.
    const c = dirs("failed-update");
    const uiNames = expectedBaselines(["ds-snapshot-fixture-padding--default"]);
    const pageNames = expectedPageBaselines(["ds-snapshot-fixture-page--default"]);
    fs.mkdirSync(c.snapshotDir, { recursive: true });
    fs.mkdirSync(c.pageSnapshotDir, { recursive: true });
    uiNames.forEach((f, i) => fs.writeFileSync(path.join(c.snapshotDir, f), `ui-${i}`));
    pageNames.forEach((f, i) => fs.writeFileSync(path.join(c.pageSnapshotDir, f), `page-${i}`));
    const ui = hashes(c.snapshotDir);
    const pages = hashes(c.pageSnapshotDir);
    assert.equal(Object.keys(ui).length, 2);
    assert.equal(Object.keys(pages).length, 10);
    const staging = stagingDirs();
    // The container run fails (the image is there): the update must not have touched the baselines.
    const r = runCatalog({ fixtures: true, update: true, docker: failingDocker, ...c });
    assert.notEqual(r.status, 0);
    assert.equal(r.notStarted, undefined, "the run itself failed, not the image pull");
    assert.deepEqual(hashes(c.snapshotDir), ui);
    assert.deepEqual(hashes(c.pageSnapshotDir), pages);
    assert.deepEqual(stagingDirs(), staging, "the staging folders are removed after the run");
  });
});
