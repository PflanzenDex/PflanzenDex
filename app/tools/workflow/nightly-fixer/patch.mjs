// US-QG-02 (issue 2670): reads a unified diff from `git diff` and says which files it touches and what kind of
// change each is. Symlinks, submodules, renames, copies, binary files, quoted names and any mode other than a plain
// file are refused: git apply would create them in ways the gate check cannot see. The worktree and the index are
// checked again after git apply (publish/verify.mjs), because a parser can be fooled and git cannot.

export const MAX_PATCH_BYTES = 200_000;
export const MAX_PATCH_FILES = 30;
const REFUSED = new Set(["symlink", "submodule", "rename", "copy", "binary", "quoted", "mode"]);
const PLAIN_MODES = new Set(["100644", "100755"]);
// [\s\S] and not "." : a value that ends in a carriage return must be read too, then refused as a mode.
const MODE_LINE = /^(?:new file mode|deleted file mode|old mode|new mode) ([\s\S]*)$/;
const INDEX_LINE = /^index [0-9a-f]+\.\.[0-9a-f]+ ?([^\n]*)$/;

/** The blocks of the patch, one per file, and the text that comes before the first block. */
function splitBlocks(text) {
  const blocks = [];
  const before = [];
  let current = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ")) {
      current = [line];
      blocks.push(current);
    } else if (current) {
      current.push(line);
    } else {
      before.push(line);
    }
  }
  return { blocks, before: before.join("\n") };
}

/** The header of one file: the lines before its first hunk. */
function headerOf(block) {
  const at = block.findIndex((line) => line.startsWith("@@"));
  return at === -1 ? block : block.slice(0, at);
}

function stripSide(value, side) {
  return value.startsWith(`${side}/`) ? value.slice(side.length + 1) : value;
}

function pathOf(block) {
  const renamed = block.find((line) => line.startsWith("rename to "));
  if (renamed) return renamed.slice("rename to ".length);
  const plus = block.find((line) => line.startsWith("+++ "))?.slice(4);
  if (plus && plus !== "/dev/null") return stripSide(plus, "b");
  const minus = block.find((line) => line.startsWith("--- "))?.slice(4);
  if (minus && minus !== "/dev/null") return stripSide(minus, "a");
  const header = /^diff --git a\/(.+) b\/(.+)$/.exec(block[0]);
  return header ? header[2] : "";
}

/** The mode values the header names, exactly as written: a trailing space or a CR stays in the value. */
function modesOf(header) {
  return header.flatMap((line) => {
    const mode = MODE_LINE.exec(line) ?? INDEX_LINE.exec(line);
    return mode?.[1] ? [mode[1]] : [];
  });
}

/** A header names one old and one new path; a second ---/+++ pair before the first hunk is refused. */
function pairProblem(path, header) {
  const minus = header.filter((line) => line.startsWith("--- ")).length;
  const plus = header.filter((line) => line.startsWith("+++ ")).length;
  return minus > 1 || plus > 1 ? `${path}: a second ---/+++ pair in the header` : null;
}

function kindOf(block, header, path) {
  const modes = modesOf(header);
  if (modes.includes("120000")) return "symlink";
  if (modes.includes("160000")) return "submodule";
  if (modes.some((mode) => !PLAIN_MODES.has(mode))) return "mode";
  if (block.some((line) => line.startsWith("rename from "))) return "rename";
  if (block.some((line) => line.startsWith("copy from "))) return "copy";
  if (
    block.some((line) => line.startsWith("Binary files ") || line.startsWith("GIT binary patch"))
  ) {
    return "binary";
  }
  if (path.startsWith('"')) return "quoted";
  if (block.some((line) => line.startsWith("new file mode"))) return "add";
  if (block.some((line) => line.startsWith("deleted file mode"))) return "delete";
  return "modify";
}

/** The files of a git patch with their kind, and the problems that make it unsafe to apply. */
export function parsePatch(text) {
  const value = String(text ?? "");
  const problems = [];
  if (Buffer.byteLength(value) > MAX_PATCH_BYTES) problems.push("the patch is too large");
  const { blocks, before } = splitBlocks(value);
  if (before.trim() !== "") problems.push("the patch has text before its first diff");
  if (blocks.length === 0) problems.push("the patch has no diff");
  if (blocks.length > MAX_PATCH_FILES)
    problems.push(`the patch touches more than ${MAX_PATCH_FILES} files`);
  const files = blocks.map((block) => {
    const path = pathOf(block);
    const header = headerOf(block);
    const pair = pairProblem(path, header);
    if (pair) problems.push(pair);
    return { path, kind: kindOf(block, header, path) };
  });
  for (const file of files) {
    if (REFUSED.has(file.kind)) problems.push(`${file.path}: ${file.kind}`);
  }
  return { ok: problems.length === 0, files, problems };
}
