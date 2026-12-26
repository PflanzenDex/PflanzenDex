// US-DEV-06 (issue 3294): the notes of 0.4.0 were longer than GitHub allows, so the tag got no release. These tests run the
// real generator with the real release configuration.
import assert from "node:assert/strict";
import test from "node:test";
import config from "../../app/config/project/release.config.js";
import { parseCommits, refusal } from "./publish-missing-release.mjs";
import { fitNotes, generateNotes, MAX_NOTES } from "./release-notes.mjs";

const plugin = config.plugins.find(
  (entry) => Array.isArray(entry) && entry[0].endsWith("tools/release/release-notes.mjs"),
);
const HASH = "0123456789abcdef0123456789abcdef01234567";
const notesFor = (messages) =>
  generateNotes(
    plugin[1],
    {
      cwd: process.cwd(),
      commits: messages.map((message) => ({
        hash: HASH,
        message,
        gitTags: "",
      })),
      lastRelease: { gitTag: "v0.1.0", gitHead: HASH },
      nextRelease: { gitTag: "v0.2.0", version: "0.2.0", gitHead: HASH },
      options: { repositoryUrl: config.repositoryUrl },
    },
    () => "### Data state\n\n- none",
  );

test("US-DEV-06 the release configuration loads one notes plugin, the one that keeps GitHub's limit", () => {
  assert.ok(plugin, "release.config.js must list tools/release/release-notes.mjs with its options");
  const names = config.plugins.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
  assert.ok(!names.includes("@semantic-release/release-notes-generator"));
});

test("US-DEV-06 the notes show features, bug fixes, performance and reverts, and end with the data state", async () => {
  const types = "feat fix perf revert refactor docs test build ci chore style".split(" ");
  const notes = await notesFor(types.map((type) => `${type}(dev): a ${type} change`));
  assert.deepEqual(notes.match(/^### .*$/gm), [
    "### Features",
    "### Bug fixes",
    "### Performance",
    "### Reverts",
    "### Data state",
  ]);
});

test("US-DEV-06 closed issues and commits are plain text, which GitHub links by itself", async () => {
  const notes = await notesFor(["feat(dev): a change\n\nCloses #12\nRefs #13"]);
  assert.match(notes, /a change 0123456, closes #12/);
  assert.doesNotMatch(notes, /issues\/12|commit\/0123456/);
});

test("US-DEV-06 notes above the limit are cut at a line end, say so and keep the data state (P-10)", () => {
  const line = `* ${"x".repeat(98)}`;
  const fitted = fitNotes(Array(2000).fill(line).join("\n"), "### Data state");
  assert.ok(fitted.length <= MAX_NOTES);
  assert.match(fitted, /\n\n\*\*These notes are cut here/);
  assert.match(fitted, /### Data state$/);
  const items = fitted.split("\n").filter((text) => text.startsWith("* "));
  assert.ok(items.length > 1000 && items.every((text) => text === line));
});

test("US-DEV-06 notes below the limit stay whole", () => {
  assert.equal(fitNotes("* a\n", "### Data state"), "* a\n\n### Data state");
});

test("US-DEV-06 a missing release is created only for a version tag on main that has none", () => {
  const good = {
    exists: () => true,
    onMain: () => true,
    released: () => false,
  };
  assert.equal(refusal("v0.4.0", good), null);
  for (const tag of ["", "0.4.0", "v0.4", "v0.4.0-rc.1", "v0.4.0; ls", "--help"])
    assert.match(refusal(tag, {}), /not a version tag/);
  assert.match(refusal("v0.4.0", { ...good, exists: () => false }), /does not exist/);
  assert.match(refusal("v0.4.0", { ...good, onMain: () => false }), /not on main/);
  assert.match(refusal("v0.4.0", { ...good, released: () => true }), /has a GitHub release/);
});

test("US-DEV-06 the commits of a tag keep their hash and their whole message", () => {
  const log = "a1\x1f2026-12-26\x1ffeat: x\n\nbody\n\x1e\nb2\x1f2026-12-25\x1ffix: y\n\x1e\n";
  assert.deepEqual(parseCommits(log), [
    {
      hash: "a1",
      committerDate: "2026-12-26",
      message: "feat: x\n\nbody",
      gitTags: "",
    },
    { hash: "b2", committerDate: "2026-12-25", message: "fix: y", gitTags: "" },
  ]);
});
