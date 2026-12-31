// The fingerprint of the gate files of a worktree (US-QG-07, issue 2554, second layer). The denylist of the Bash guard cannot name
// every way a shell writes a file, so the hook also takes the fingerprint of the gate files before each Bash command (guard-bash)
// and after it (after-bash). A change of the content in between blocks the next step, and a state that cannot be read blocks too.
// Round 3: the content is hashed every time, streamed in chunks; no entry is reused by mtime or size. A file above the
// cap is not hashed: the fingerprint then throws, and the caller blocks (fail closed). Any other read error throws as well.
// The fingerprint is { "<path>": [mtimeMs, size, sha256] }; a change counts only when the content hash differs.
// Issue 2557: a gate file whose content equals its blob in origin/dev is reviewed work that a fast-forward, a merge of
// origin/dev or a fresh worktree brought in; it does not block and is logged as `applied (origin/dev)`.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { timeLeft } from "./hook-budget.mjs";
import { sealRead, sealWrite } from "./gate-seal.mjs";

export const HASH_CAP = 64 * 1024 * 1024;
export const APPLIED_FROM_DEV = "applied (origin/dev)";
// A commit id: 40 hex digits (SHA-1) or 64 (SHA-256). Every sha that reaches a git command is checked against it first.
export const SHA = /^[0-9a-f]{40,64}$/;
const CHUNK = 64 * 1024;

// The entry of one file: its stat and the hash of its whole content. A file that is missing has no entry; any other error throws.
function entryOf(abs) {
  let stat;
  try {
    stat = fs.statSync(abs);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  if (!stat.isFile()) return null;
  if (stat.size > HASH_CAP)
    throw new Error(`${abs} is too large to fingerprint (${stat.size} bytes)`);
  const hash = createHash("sha256");
  const fd = fs.openSync(abs, "r");
  try {
    const buffer = Buffer.alloc(CHUNK);
    for (
      let n = fs.readSync(fd, buffer, 0, CHUNK, null);
      n > 0;
      n = fs.readSync(fd, buffer, 0, CHUNK, null)
    )
      hash.update(buffer.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return [stat.mtimeMs, stat.size, hash.digest("hex")];
}

// The fingerprint of the given paths, relative to `root`.
export function takeFingerprint(root, paths) {
  const files = {};
  for (const rel of paths) {
    const entry = entryOf(path.join(root, rel));
    if (entry) files[rel] = entry;
  }
  return files;
}

// The paths whose content differs between two fingerprints: added, removed or changed. Sorted.
export function changedPaths(previous, next) {
  const same = (a, b) =>
    (a === undefined && b === undefined) || (a !== undefined && b !== undefined && a[2] === b[2]);
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...keys].filter((key) => !same(previous[key], next[key])).sort();
}

const gitOut = (folder, args, input) => {
  const result = spawnSync("git", args, {
    cwd: folder,
    input,
    encoding: "utf8",
    timeout: timeLeft(10000),
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed (${result.status})`);
  return result.stdout;
};

// The blob ids of the origin/dev commit `sha`, { "<path>": "<oid>" }, for the paths that `keep` accepts. `sha` is the trusted commit of
// the origin record (gate-origin, round 6, issue 3429 M3), never the local ref: a command can move the local ref, the record cannot be
// moved by one. Throws when the commit is missing or git fails; the caller then keeps the block (fail closed).
export function originDevBlobs(folder, keep, sha) {
  if (!SHA.test(sha ?? "")) throw new Error("there is no trusted origin/dev commit");
  gitOut(folder, ["rev-parse", "--verify", "-q", `${sha}^{commit}`]);
  return treeBlobs(folder, sha, keep);
}

// The blob ids of the merge base of HEAD and the trusted origin/dev commit `sha`, for the paths that `keep` accepts (issue 2893). The
// merge base is a commit of dev, so its gate files are reviewed. A worktree cut from an older dev keeps that state until it merges dev
// again. Throws when there is no trusted commit, or the merge base is missing or git fails; the caller then keeps the block.
export function mergeBaseBlobs(folder, keep, sha) {
  if (!SHA.test(sha ?? "")) throw new Error("there is no trusted origin/dev commit");
  gitOut(folder, ["rev-parse", "--verify", "-q", `${sha}^{commit}`]);
  const base = gitOut(folder, ["merge-base", "HEAD", sha]).trim();
  if (!SHA.test(base)) throw new Error("git merge-base gave no commit");
  return treeBlobs(folder, base, keep);
}

function treeBlobs(folder, commit, keep) {
  const blobs = {};
  const tree = gitOut(folder, ["ls-tree", "-r", "-z", "--full-tree", commit]);
  for (const line of tree.split("\0")) {
    const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(line);
    if (match && keep(match[2])) blobs[match[2]] = match[1];
  }
  return blobs;
}

// The paths of `rels` whose file in the worktree at `folder` equals its blob in `blobs` (a file absent in both counts as equal),
// as a Set. Any git error throws (fail closed). Issue 2578: a symlink is compared by its link text, as git stores it. The old
// code hashed what the link points to; a link to a folder (the skill links under the .claude folder) made `git hash-object` fail
// with 128, so no real worktree was ever verified. A path that is neither a file nor a link (a folder) is not equal.
export function matchingOriginDev(folder, rels, blobs) {
  const local = {};
  const files = [];
  for (const rel of rels) {
    let stat = null;
    try {
      stat = fs.lstatSync(path.join(folder, rel));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (stat?.isSymbolicLink())
      local[rel] = gitOut(
        folder,
        ["hash-object", "--stdin"],
        fs.readlinkSync(path.join(folder, rel)),
      ).trim();
    else if (stat?.isFile()) files.push(rel);
  }
  const ids = files.length
    ? gitOut(folder, ["hash-object", "--no-filters", "--stdin-paths"], `${files.join("\n")}\n`)
        .trim()
        .split("\n")
    : [];
  if (ids.length !== files.length) throw new Error("git hash-object returned a wrong count");
  files.forEach((rel, i) => {
    local[rel] = ids[i];
  });
  return new Set(rels.filter((rel) => local[rel] === blobs[rel]));
}

// The stored fingerprint, or null when it is missing, unsigned or unreadable (the caller then blocks, fail closed).
// The one sealed record of a worktree's git folder (round 6, issue 3429 M3): `files` is the gate-file state of the last check, `origin` the
// origin/dev commit that the real remote confirmed, with the URL of origin it was read from (gate-fingerprint.mjs originDevBlobs takes
// that sha, never the local ref). Both sit in one record, so a store of one never drops the other, and a command cannot change either
// without the key. A record that is missing, unsigned or unreadable reads as { files: null, origin: null }. An origin with sha null pins
// the URL of the first check, before the remote confirmed a commit (round 8, issue 3429, review 4, minor C); it gives no trust.
export function readRecord(file, key) {
  const text = sealRead(file, key);
  if (text === null) return { files: null, origin: null };
  try {
    const record = JSON.parse(text);
    const files =
      record && typeof record.files === "object" && record.files !== null ? record.files : null;
    const o = record?.origin;
    const origin =
      o && typeof o === "object" && (o.sha === null || SHA.test(o.sha)) && typeof o.url === "string"
        ? { sha: o.sha, url: o.url }
        : null;
    return { files, origin };
  } catch {
    return { files: null, origin: null };
  }
}

export function writeRecord(file, key, record) {
  sealWrite(file, key, `${JSON.stringify({ files: record.files, origin: record.origin })}\n`);
}

export function loadFingerprint(file, key) {
  return readRecord(file, key).files;
}

// Stores the gate-file state and keeps the origin that the record holds.
export function storeFingerprint(file, key, files) {
  writeRecord(file, key, { files, origin: readRecord(file, key).origin });
}

// Stores the origin record { sha, url } and keeps the gate-file state that the record holds.
export function storeOrigin(file, key, origin) {
  writeRecord(file, key, { files: readRecord(file, key).files, origin });
}
