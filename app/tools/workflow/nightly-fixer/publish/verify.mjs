// US-QG-02 (issue 2670): the checks that git itself gives back after `git apply` and `git add`. The patch parser reads
// the patch text; these read what git did with it, so a parser that was fooled still cannot commit a file the patch
// did not name. Pure functions: the caller runs git and passes its output.

const CLEAN_CODES = new Set([" ", "M", "A", "D", "?"]);
const PLAIN_MODES = new Set(["100644", "100755"]);
const RAW_RECORD = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])(\d*)$/;

/**
 * Problems in `git status --porcelain -z --untracked-files=all --ignored=matching`: every entry must be a plain change
 * (modified, added, deleted or untracked) to one of the named paths. Renames, copies, type changes, ignored files and
 * unnamed paths are problems; so is a named path that is missing.
 */
export function statusProblems(text, paths) {
  const expected = new Set(paths);
  const seen = new Set();
  const problems = [];
  const tokens = String(text ?? "").split("\0");
  for (let index = 0; index < tokens.length; index += 1) {
    const entry = tokens[index];
    if (entry === "") continue;
    const [x, y] = [entry[0], entry[1]];
    const path = entry.slice(3);
    if (!CLEAN_CODES.has(x) || !CLEAN_CODES.has(y)) {
      problems.push(`${path}: status ${x}${y}`);
      if (x === "R" || x === "C" || y === "R" || y === "C") index += 1;
      continue;
    }
    if (!expected.has(path)) problems.push(`${path}: not named by the patch`);
    else seen.add(path);
  }
  for (const path of expected) {
    if (!seen.has(path)) problems.push(`${path}: missing from the worktree`);
  }
  return problems;
}

/**
 * Problems in `git diff --cached --raw -z --no-renames`: each record is a file mode change or add, modify or delete of
 * a plain file (100644 or 100755), and the staged paths are exactly the named ones.
 */
export function stagedProblems(text, paths) {
  const tokens = String(text ?? "")
    .split("\0")
    .filter((token) => token !== "");
  const expected = new Set(paths);
  const seen = new Set();
  const problems = [];
  for (let index = 0; index < tokens.length; index += 2) {
    const meta = RAW_RECORD.exec(tokens[index] ?? "");
    const path = tokens[index + 1] ?? "";
    if (!meta) {
      problems.push(`unreadable record: ${tokens[index]}`);
      continue;
    }
    const [, srcMode, dstMode, , , status] = meta;
    const bad = stagedRecordProblem(status, srcMode, dstMode);
    if (bad) problems.push(`${path}: ${bad}`);
    if (!expected.has(path)) problems.push(`${path}: not named by the patch`);
    else seen.add(path);
  }
  for (const path of expected) {
    if (!seen.has(path)) problems.push(`${path}: not staged`);
  }
  return problems;
}

/** The reason one staged record is not a plain add, modify or delete, or null when it is one. */
function stagedRecordProblem(status, srcMode, dstMode) {
  if (!["A", "M", "D"].includes(status)) return `status ${status}`;
  if (status === "A" && srcMode !== "000000") return `source mode ${srcMode} on an add`;
  if (status !== "A" && !PLAIN_MODES.has(srcMode)) return `source mode ${srcMode}`;
  if (status === "D" && dstMode !== "000000") return `target mode ${dstMode} on a delete`;
  if (status !== "D" && !PLAIN_MODES.has(dstMode)) return `target mode ${dstMode}`;
  return null;
}
