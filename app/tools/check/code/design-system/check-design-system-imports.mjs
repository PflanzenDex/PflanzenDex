// Layer rules for imports (DS-01, DS-02, DS-42 in docs/guides/reference/design-system.md): ui < shared < modules, and
// modules only through their index. Used by check-design-system.mjs for every import line of a .ts or .tsx file that is no
// test. A path that starts with `@/` and a relative path to the same file are judged alike (issue 3128).
import path from "node:path";

// Design-system folders that hold no module (FR-QG-23 step 2: shared/ holds ui, patterns, platform, lib and testing;
// step 3: app/ is the composition root, which is no module either, so deep imports into it are not checked for DS-42;
// step 4 removed components/, the collector cards are in the pokedex module).
const RESERVED_DIRS = new Set(["app", "shared", "styles"]);
const IMPORT = /(?:from|import)\s*\(?\s*["']((?:@|\.\.?)\/[^"']+)["']/;

// The path below src/ that an import names, for `@/x` and for a path relative to the importing file.
const pathInSrc = (file, spec) =>
  spec.startsWith("@/")
    ? spec.slice(2)
    : path.posix.join(path.posix.dirname(file), spec).replace(/\/$/, "");

// A file or an import target: its top folder and the rest below it. shared/data is the former kernel: for these rules it
// is a module of its own, entered through its index (DS-42 as before). `x/index` is the index itself.
function placeOf(inSrc) {
  const parts = inSrc.replace(/\/index(?:\.ts|\.tsx)?$/, "").split("/");
  const kernel = parts[0] === "shared" && parts[1] === "data";
  const [top, ...rest] = kernel ? ["kernel", ...parts.slice(2)] : parts;
  return { top, rest: rest.length > 0 ? rest.join("/") : undefined };
}

// Texts only, no code and so no index: the released news (`news/news.de.json`).
const TEXT_DIRS = new Set(["news"]);
// The index of shared/data re-exports shared/request and builds on shared/platform. Files there that need a part of
// shared/data name its file: through the index they would import themselves (a cycle). shared/testing resets its state.
const BELOW_KERNEL_INDEX = /^shared\/(?:platform|request|testing)\//;

function isDeepImport(file, target) {
  if (target.rest === undefined || TEXT_DIRS.has(target.top)) return false;
  return !(target.top === "kernel" && BELOW_KERNEL_INDEX.test(file));
}

// Composites: shared/patterns. The app (app/, formerly components/ and shell/) is above shared and never imported from it.
const isComposite = ({ top, rest }) => top === "shared" && rest?.startsWith("patterns");
const isAbove = ({ top }) => top === "app";
// Pattern files (DS-02): shared/patterns, and the app-shell components (app/frame) with the shell fixtures of the stories,
// which were under components/shared until step 3.
const PATTERN_FILE =
  /^(?:shared\/patterns\/|app\/(?:frame\/(?:app-shell|global-header|mobile-nav-bar|side-nav)|stories\/shell)\/)/;
const isPatternFile = (file) => PATTERN_FILE.test(file);

export function importViolations(file, line) {
  const match = line.match(IMPORT);
  if (match === null) return [];
  const spec = match[1];
  const inSrc = pathInSrc(file, spec);
  if (inSrc.startsWith("..") || inSrc === ".") return []; // outside src/, or src/ itself
  const target = placeOf(inSrc);
  const targetIsModule = !RESERVED_DIRS.has(target.top);
  // A module names its own files with a relative path.
  if (targetIsModule && !spec.startsWith("@/") && target.top === placeOf(file).top) return [];
  const found = [];
  if (file.startsWith("shared/ui/") && (targetIsModule || isComposite(target) || isAbove(target)))
    found.push("DS-01");
  if (isPatternFile(file) && targetIsModule) found.push("DS-02");
  if (targetIsModule && isDeepImport(file, target)) found.push("DS-42");
  return found;
}
