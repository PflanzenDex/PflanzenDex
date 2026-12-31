// Tests of the origin/dev comparison of the gate fingerprint (US-QG-07, issue 3430, round 4 finding 1; round 6 finding M3): the gate files of
// origin/dev are read from the trusted commit that the caller passes (the sealed origin record), never from a name. A local tag or branch
// named `origin/dev` cannot change which commit is read. Real git in a temporary repository, removed when its test ends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { originDevBlobs } from "./gate-fingerprint.mjs";

const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);
const git = (cwd, args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd,
    env: ENV,
    stdio: "ignore",
    encoding: "utf8",
  });
const out = (cwd, args) =>
  execFileSync("git", args, {
    cwd,
    env: ENV,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
const GATE = ".claude/hooks/rules.mjs";
const keep = (rel) => rel === GATE;

// A repository whose origin/dev (the remote-tracking ref) holds the gate file `A`, and whose main holds `B`. Returns the sha of origin/dev.
function repo(t) {
  const root = mkdtempSync(join(tmpdir(), "gate-origin-dev-3430-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ["init", "-q", "-b", "main"]);
  mkdirSync(join(root, ".claude/hooks"), { recursive: true });
  writeFileSync(join(root, GATE), "A\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "A"]);
  git(root, ["update-ref", "refs/remotes/origin/dev", "HEAD"]);
  const sha = out(root, ["rev-parse", "refs/remotes/origin/dev"]).trim();
  return { root, sha };
}

// Round 6 (M3): originDevBlobs takes the trusted sha as its third argument. The expectations of the round-4 tests are unchanged: the
// blob of origin/dev is still the blob A, whatever the shadow name points at.
test("US-QG-07, issue 3430 (round 4, finding 1): the gate files of origin/dev are read from the trusted commit, not from a local tag of that name", (t) => {
  const { root, sha } = repo(t);
  const blobA = out(root, ["rev-parse", `refs/remotes/origin/dev:${GATE}`]).trim();
  writeFileSync(join(root, GATE), "B\n");
  git(root, ["commit", "-q", "-am", "B"]);
  // The shadow: the short name `origin/dev` now resolves to this tag (git prefers a tag over a remote-tracking ref).
  git(root, ["tag", "origin/dev", "HEAD"]);
  assert.equal(originDevBlobs(root, keep, sha)[GATE], blobA);
});

test("US-QG-07, issue 3430 (round 4, finding 1): a local branch named origin/dev does not change the gate files of origin/dev", (t) => {
  const { root, sha } = repo(t);
  const blobA = out(root, ["rev-parse", `refs/remotes/origin/dev:${GATE}`]).trim();
  writeFileSync(join(root, GATE), "B\n");
  git(root, ["commit", "-q", "-am", "B"]);
  git(root, ["branch", "origin/dev", "HEAD"]);
  assert.equal(originDevBlobs(root, keep, sha)[GATE], blobA);
});

// Round 6 (M3, new): a name is not a commit. The shadow tag cannot stand in for the trusted sha, so the call is refused.
test("US-QG-07, issue 3430 (round 6, finding M3): a name given in place of the trusted sha is refused, so a shadow tag cannot be read", (t) => {
  const { root } = repo(t);
  git(root, ["tag", "origin/dev", "HEAD"]);
  assert.throws(() => originDevBlobs(root, keep, "origin/dev"), /no trusted origin\/dev commit/);
});

// Round 6 (M3, new): a trusted sha that git does not hold fails closed: the call throws, and the gate keeps its block.
test("US-QG-07, issue 3430 (round 6, finding M3): a trusted sha that git does not hold throws, so the gate keeps asking", (t) => {
  const { root } = repo(t);
  assert.throws(() => originDevBlobs(root, keep, "a".repeat(40)));
});
