// US-QG-02 (issue 2670): reads a unified diff from `git diff` and says which files it touches and what kind of
// change each is. Symlinks, submodules, renames, copies, binary files and quoted names are refused: git apply
// would create them in ways the gate check cannot see.

export const MAX_PATCH_BYTES = 200_000;
export const MAX_PATCH_FILES = 30;
const REFUSED = new Set(["symlink", "submodule", "rename", "copy", "binary", "quoted"]);
const MODE_LINE = /^(?:new file|deleted file|new|old) mode (\d{6})$|^index \S+ (\d{6})$/;

function blocksOf(text) {
  const blocks = [];
  let current = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("diff --git ")) {
      current = [line];
      blocks.push(current);
    } else if (current) {
      current.push(line);
    }
  }
  return blocks;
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

function modesOf(block) {
  return block
    .map((line) => MODE_LINE.exec(line))
    .filter(Boolean)
    .map((match) => match[1] ?? match[2]);
}

function kindOf(block, path) {
  const modes = modesOf(block);
  if (modes.includes("120000")) return "symlink";
  if (modes.includes("160000")) return "submodule";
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
  const blocks = blocksOf(value);
  if (blocks.length === 0) problems.push("the patch has no diff");
  if (blocks.length > MAX_PATCH_FILES)
    problems.push(`the patch touches more than ${MAX_PATCH_FILES} files`);
  const files = blocks.map((block) => {
    const path = pathOf(block);
    return { path, kind: kindOf(block, path) };
  });
  for (const file of files) {
    if (REFUSED.has(file.kind)) problems.push(`${file.path}: ${file.kind}`);
  }
  return { ok: problems.length === 0, files, problems };
}
