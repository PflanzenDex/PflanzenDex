// Bash commands that write a gate file (US-QG-07, issue 2554, round 2). This is the first of two layers: the Bash guard judges the
// command before it runs, and the fingerprint of the gate files (after-bash) catches what a shell did anyway. The command is read
// the way a shell splits its words, and each write target is judged. Pure: the caller answers whether a path is a gate file
// (run.mjs: case-corrected, with the links followed), and opts tell it about folders, hard links and the caller's actor.
// Verdicts: deny for a gate file, a folder that holds gate files, a hard link, a hook record, and any unclear target from a
// subagent; ask for an unclear target from the main session and for a tool that can rewrite the tree.
import path from "node:path";
import { MIGRATION_REASON } from "./rules.mjs";
import { ParseError, tokenize } from "./shell-words.mjs";
import { heavyRuns, makeCommand, runBudget, spendRun, TOO_MANY_RUNS } from "./make-heavy.mjs";
import { unwrapWords } from "./wrappers.mjs";
// Round 7 (issue 3429, review 3, minor 6): the judgement checks the budget of the hook call (hook-budget.mjs) while it runs.
import { BudgetSpent, budgetOver } from "./hook-budget.mjs";

const MAX_DEPTH = 8;
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
// `source` and `.` run a file's commands in the shell itself, as a shell runs a script (issue 3151, round 2: unjudged before).
const SOURCERS = new Set(["source", "."]);
const runsFile = (name) => SHELLS.has(name) || SOURCERS.has(name);
// A Node or Python script by its name: a shell that runs it keeps today's answer (issue 3151, owner decision 2026-12-25).
const SCRIPT_FILE = /\.(?:[cm]?[jt]s|tsx|jsx|py)$/;
// Programs that run code given as text: their arguments and heredoc bodies are judged as script text.
const SCRIPT_PROGRAM = /^(?:python[\d.]*|node|perl|ruby|php|deno|bun|awk|gawk)$/;
// Interpreter options whose next word is their value, not the script file (issue 2554, review of #2555).
const VALUE_OPTIONS = new Set([
  "--import",
  "--require",
  "-r",
  "--loader",
  "--experimental-loader",
  "--env-file",
  "--conditions",
  "-C",
  "--input-type",
  "-W",
  "-X",
]);
// Make targets that rewrite files of the tree (issue 2554): their recipes are not read, so the command is unclear.
const MAKE_WRITERS = new Set(["format", "layout-fix", "layout-baseline", "ds-snapshots"]);
const MAIN_MAKE_WRITERS = new Set(["format", "layout-fix", "layout-baseline"]);
// The commands that stand for another program (gsed is GNU sed on macOS).
const programOf = (word) => {
  const name = path.basename(word);
  return name === "gsed" || name === "ssed" ? "sed" : name;
};
const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const INLINE_CODE = /^-[a-zA-Z]*c[a-zA-Z]*$/; // sh -c, -lc, -ec
// Commands whose operands are written (or removed), and the editors that write the file they open.
const WRITES_OPERANDS = new Set([
  "tee",
  "truncate",
  "unlink",
  "shred",
  "sponge",
  "vim",
  "vi",
  "ed",
  "ex",
  "nano",
  "emacs",
  "pico",
]);
const REMOVES = new Set(["rm", "mv"]);
// Commands that copy or link: the destination (the folder of -t, else the last operand) is written.
const COPIES = new Set(["cp", "install", "rsync", "ln"]);
// Tools that may rewrite any file of the tree: the Edit tool is the way for a gate file.
const WHOLE_TREE = new Set(["patch", "tar", "unzip", "cpio", "bsdtar", "7z", "unrar"]);
// git subcommands that may rewrite the tree, and those that write the paths they are given.
const WHOLE_TREE_GIT = new Set([
  "apply",
  "am",
  "merge",
  "rebase",
  "cherry-pick",
  "revert",
  "pull",
  "stash",
]);
const GIT_PATH_OPS = new Set(["checkout", "restore", "rm", "mv"]);
const OUTPUT_OPTIONS = new Map([
  ["curl", ["-o", "--output"]],
  ["wget", ["-O", "--output-document"]],
]);
const XARGS_VALUED = new Set(["-I", "-n", "-d", "-P", "-L", "-s", "-a", "-E"]);
// Script text that writes a file: an open for writing (Python, Ruby, Perl, Node), a write or a delete call, or an in-place option.
const WRITE_TEXT = [
  // Modes that write: w, a, x, w+, a+, r+, wb, ab, and their + and b forms (round 3). A read mode (r, rb) does not match.
  /\bopen(?:Sync)?\s*\([^;]*?(?:['"](?=[rwaxb+]{1,3}['"])[rwaxb+]*[wax+][rwaxb+]*['"]|['"]\+?>{1,2})/,
  /\bopen\s+\w+\s*,\s*['"]\+?>{1,2}/,
  /\.write_(?:text|bytes)\b/,
  /\b(?:writeFile|appendFile|copyFile|rename|unlink|rmdir|truncate|rm|cp)(?:Sync)?\b|\b(?:writeSync|createWriteStream)\b/,
  /\bshutil\.(?:copy\w*|move)\b/,
  /\bos\.(?:rename|replace|remove|unlink|truncate)\b/,
  /\bFile\.(?:write|delete)\b|\bIO\.(?:write|binwrite|copy_stream)\b|\bFileUtils\./,
  /(?:^|\s)(?:-[A-Za-z]*i|--inplace)/,
];
// Words of a script that may name a file: split on quotes, spaces and the punctuation of a call.
const CANDIDATE_SPLIT = /[\s'"`(){}[\],=:;<>|&+]+/;
// awk writes with `print > "file"`; sed writes with its `w file` command and the `w` flag of `s///`.
const AWK_REDIRECT = />\s*(?:"([^"]*)"|'([^']*)'|([^\s;}()]+))/g;
const SED_WRITE = /(?:^|[\s;{}!/\d$])[wW]\s+(\S+)/g;
// A heredoc: its head (with the rest of the line) and its body (none for an empty one) up to the end word (quoted or not, indented
// or not). A `<<<` is a here-string, whose next lines are commands.
const HEREDOC = /(?<!<)<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n(?:[\s\S]*?\n)??\s*\2(?=\n|$)/g;
const FD_DUPLICATE = /^&(\d+|-)$/;
const IN_PLACE = { sed: /^-[nErsuz]*i/, perl: /^-[pnaclswWx0-9]*i/ };
const SED_OPTIONS = {
  scriptFlag: (v) => /^-[a-zA-Z]*[ef]$/.test(v) || /^--(expression|file)(=|$)/.test(v),
  valued: (v) => /^-[a-zA-Z]*[efl]$/.test(v) || /^--(expression|file|line-length)$/.test(v),
};
const PERL_OPTIONS = {
  scriptFlag: (v) => /^-[a-zA-Z]*[eE]$/.test(v),
  valued: (v) => /^-[a-zA-Z]*[eEIMm]$/.test(v),
};
// A hook record: the name of a record or a glob that can match one (issue 2554). Quotes and backslashes are dropped first.
const RECORD_TARGET = /claude-g|\.git\/.*[*?[].*(log\.jsonl|\.json)/i;
const HOOK_MODULE =
  /(?:^|[\s/'"`])(?:gate-(?:log|confirmations|seal|allow|fingerprint|names|guard)|run)\.mjs\b/;

const finding = (decision, file, reason) => ({ decision, file, reason });
const deny = (label) =>
  finding(
    "deny",
    label,
    `This command writes a gate file (${label}). Agents change gate files only with the Edit or Write tool, where the owner is asked (US-QG-07, issue 2554). Use the Edit tool.`,
  );
const denyBranchMigration = (label) =>
  finding(
    "deny",
    label,
    `This command writes a committed migration (${label}). Use the Edit tool, where the owner is asked (US-DEV-07, issue 3374).`,
  );
const denyRecord = (label) =>
  finding(
    "deny",
    label,
    `This command writes a hook record (${label}). Only the hook and the make targets write the records (US-QG-07, issue 2554).`,
  );
const denyFolder = (label) =>
  finding(
    "deny",
    label,
    `This command writes or removes a folder (${label}) that holds gate files. Use the Edit tool for each gate file (US-QG-07, issue 2554).`,
  );
const denyLink = (label) =>
  finding(
    "deny",
    label,
    `This command writes through a hard link (${label}), a second name of a file that may be a gate file. Use the Edit tool (US-QG-07, issue 2554).`,
  );
// An unclear target: the main session is asked, a subagent is refused (Subagents do not edit gate files, issue 2554).
const unclear = (ctx, label, reason) =>
  finding(
    ctx.subagent ? "deny" : "ask",
    label,
    ctx.subagent
      ? `${reason} Subagents do not edit gate files, so this command is refused. Report it to the ticket lead (US-QG-07, issue 2554).`
      : `${reason} Use the Edit tool for a gate file (US-QG-07, issue 2554).`,
  );
const askDynamic = (ctx, label) =>
  unclear(
    ctx,
    label,
    `This command writes to a path that cannot be read (${label}), and the path may be a gate file.`,
  );
const askUnknownFolder = (ctx, label) =>
  unclear(
    ctx,
    label,
    `This command writes ${label}, and the folder it runs in is not known, so the path may be a gate file.`,
  );
const askWholeTree = (ctx, name) =>
  unclear(
    ctx,
    name,
    `This command can rewrite any file of the tree (${name}), so it may write a gate file.`,
  );
const denyUnreadable = (label) =>
  finding(
    "deny",
    label,
    `This command cannot be read well enough to see its write targets, and it names a gate file (${label}). Use the Edit tool for a gate file, or write the command as plain commands (US-QG-07, issue 2554).`,
  );

// The heredocs of a text: each body is taken out of the text and kept with the line of its head, which says what runs it. `exact`
// is true when the shell ends the body at the same line: `<<` needs the bare end word, `<<-` allows tabs in front of it. Another
// indented end word is text of the body for the shell, which reads on.
function splitHeredocs(text) {
  const bodies = [];
  const stripped = text.replace(HEREDOC, (match, quote, word, rest, offset) => {
    const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
    const last = match.slice(match.lastIndexOf("\n") + 1);
    bodies.push({
      text: match.slice(match.indexOf("\n") + 1),
      line: text.slice(lineStart, offset) + rest,
      quoted: quote !== "",
      exact: (match.startsWith("<<-") ? last.replace(/^\t+/, "") : last) === word,
    });
    return `<<heredoc${rest}`;
  });
  return { text: stripped, bodies };
}

// The simple commands of a token list: words and redirections of each, split at the operators. A redirection takes the next word.
// `>>` and `<<<` are several tokens; `>&word` is `&` and the word; `>|word` is `|` and the word. A command after a pipe knows the
// command before it (pipedFrom), so that `echo text | sh` judges the text.
function simpleCommands(tokens) {
  const commands = [];
  let current = null;
  let last = null;
  let pipeNext = false;
  // The operator that joins a command to the one before it (`&&`, `;`, `|`, …): `cd X && make` runs make only after cd succeeded.
  let opBefore = null;
  const start = () => {
    current ??= { words: [], redirs: [], pipedFrom: pipeNext ? last : null, joinedBy: opBefore };
    opBefore = null;
    pipeNext = false;
    return current;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.op !== undefined) {
      if (current) {
        commands.push(current);
        last = current;
      }
      current = null;
      opBefore = t.op;
      pipeNext = t.op === "|" || t.op === "|&";
    } else if (t.redir) {
      const cmd = start();
      const group = [t];
      while (tokens[i + 1]?.redir) group.push(tokens[++i]);
      const dirs = group.map((g) => g.dir);
      const writes = dirs.includes(">");
      let target = tokens[i + 1];
      if (writes && ((target?.value === "&" && !target.dynamic) || target?.op === "|"))
        target = tokens[(i += 1) + 1];
      if (target && target.op === undefined && !target.redir) {
        cmd.redirs.push({
          dir: writes ? ">" : "<",
          target,
          herestring: !writes && group.length >= 3,
          // `>>` is two `>` tokens: the file keeps its old text and the new one follows it (issue 3151).
          append: writes && group.filter((g) => g.dir === ">").length >= 2,
        });
        i++;
      }
    } else {
      start().words.push(t);
    }
  }
  if (current) commands.push(current);
  // A command whose output a later one reads is marked, so that the text it writes is not trusted (issue 3151, round 3).
  for (const c of commands) if (c.pipedFrom) c.pipedFrom.pipesOut = true;
  return commands;
}

// The words of the command itself: assignments, compound words, `function NAME`, and wrappers in front are skipped.
// xargs is judged by judgeXargs (its input is unknown), so the unwrap stops at it.
const XARGS_STOP = new Set(["xargs"]);
const unwrap = (words) => unwrapWords(words, XARGS_STOP).words;

// The operands of a command: the words that are not options. After `--` every word is an operand.
function operands(args) {
  const out = [];
  let options = true;
  for (const arg of args) {
    if (options && arg.value === "--") options = false;
    else if (options && arg.value.startsWith("-") && arg.value !== "-") continue;
    else out.push(arg);
  }
  return out;
}

// Item g of issue 3151: the options of prettier that take a value. `--cache-location` is no entry: its value is judged as written.
const PRETTIER_VALUED = new Set([
  "--config",
  "--config-precedence",
  "--ignore-path",
  "--plugin",
  "--plugin-search-dir",
  "--parser",
  "--cache-strategy",
  "--log-level",
  "--stdin-filepath",
  "--tab-width",
  "--print-width",
  "--trailing-comma",
  "--end-of-line",
  "--cursor-offset",
  "--range-start",
  "--range-end",
  "--arrow-parens",
  "--quote-props",
  "--prose-wrap",
  "--html-whitespace-sensitivity",
  "--object-wrap",
  "--embedded-language-formatting",
]);

// The file operands of prettier: every word that is not an option and not the value of a valued option. After `--` every word is a
// file, also one that looks like an option.
function prettierFiles(args) {
  const files = [];
  const end = args.findIndex((a) => a.value === "--");
  const options = end < 0 ? args : args.slice(0, end);
  for (let i = 0; i < options.length; i++) {
    if (!options[i].value.startsWith("-")) files.push(options[i]);
    else if (PRETTIER_VALUED.has(options[i].value)) i++;
  }
  return end < 0 ? files : [...files, ...args.slice(end + 1)];
}

// The files of a sed or perl call: the operands without the options' values. Without a script option the first operand is the
// script, which is no file (`sed -i 's/a/b/' Makefile`).
function fileOperands(args, { scriptFlag, valued }) {
  const files = [];
  let hasScript = false;
  let options = true;
  for (let i = 0; i < args.length; i++) {
    const value = args[i].value;
    if (options && value === "--") options = false;
    else if (options && value.startsWith("-") && value !== "-") {
      if (scriptFlag(value)) hasScript = true;
      if (valued(value)) i++;
    } else files.push(args[i]);
  }
  return hasScript ? files : files.slice(1);
}

const isInPlace = (program, args) =>
  args.some(
    (a) =>
      (program === "sed" && (a.value === "--in-place" || a.value.startsWith("--in-place="))) ||
      IN_PLACE[program].test(a.value),
  );

// The destination of cp, install, rsync and ln: the folder of -t, else the last operand; and the operands that are sources.
function destinationOf(args) {
  const t = args.findIndex((a) => a.value === "-t" || a.value === "--target-directory");
  if (t >= 0)
    return { dest: args[t + 1], sources: operands(args).filter((a) => a !== args[t + 1]) };
  const attached = args.find((a) => a.value.startsWith("--target-directory="));
  if (attached) {
    const dest = { ...attached, value: attached.value.slice("--target-directory=".length) };
    return { dest, sources: operands(args) };
  }
  const ops = operands(args);
  return { dest: ops.at(-1), sources: ops.slice(0, -1) };
}

// The texts a regular expression captures, one per match (the first group that matched).
const captures = (pattern, text) =>
  [...text.matchAll(pattern)].map((m) => m.slice(1).find((g) => g !== undefined)).filter(Boolean);

// Adjacent string pieces are one word: "Make"+"file" and "Make" "file" (issue 2554).
const joinFragments = (text) => text.replace(/["'`]\s*\+?\s*["'`]/g, "");

// The words of a script that may name a file: awk's output redirections, and every word of a text that writes.
function scriptWrites(text, program) {
  const redirected = program === "awk" || program === "gawk" ? captures(AWK_REDIRECT, text) : [];
  const joined = joinFragments(text);
  if (!WRITE_TEXT.some((pattern) => pattern.test(joined))) return redirected;
  return [...redirected, ...joined.split(CANDIDATE_SPLIT).filter(Boolean)];
}

// The path a word names from one folder: an absolute path, or a relative one from the folder (null when the folder is unknown).
function pathFrom(base, word) {
  if (path.isAbsolute(word)) return path.resolve(word);
  return base === null ? null : path.resolve(base, word);
}

// `a{b,c}d` as its alternatives (one level, up to 64 words).
function expandBraces(word) {
  const m = /\{([^{}]*,[^{}]*)\}/.exec(word);
  if (!m) return [word];
  const out = m[1]
    .split(",")
    .flatMap((alt) =>
      expandBraces(word.slice(0, m.index) + alt + word.slice(m.index + m[0].length)),
    );
  return out.length > 64 ? [word] : out;
}

// A glob as a regular expression (case-insensitive: this disk is case-insensitive, issue 2554).
function globRegExp(pattern) {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else if (c === "[" && pattern.indexOf("]", i + 1) > i) {
      const end = pattern.indexOf("]", i + 1);
      re += pattern.slice(i, end + 1);
      i = end;
    } else re += c.replace(/[.+^${}()|\\/[\]]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

// Judges one write target (a word of a command) from every folder the shell may be in (issue 2554). A static path is a gate file, a
// folder that holds gate files (when `containsGates`), or a hard link. A glob counts its wildcards as one character and also
// matches the gate files as patterns. A variable, a substitution or an unknown folder is unclear. `migrations` says what happens to
// a migration at the target: its text is written ("write"), it is removed or renamed ("remove"), or git restores it ("restore").
function judgeTarget(
  word,
  ctx,
  { containsGates = false, written = false, migrations = "write" } = {},
) {
  const value = word.value;
  if (value === "-" || (value === "" && word.subst.length === 0)) return;
  for (const alt of word.dynamic
    ? [word]
    : expandBraces(value).map((v) => ({ ...word, value: v }))) {
    if (written) recordWritten(alt, ctx);
    judgeOne(alt, ctx, containsGates);
    if (migrations !== "restore") judgeMigrations(alt, ctx, migrations === "remove");
  }
}

// The migrations a target names, directly, by a glob or as the folder that a command removes (US-DEV-07, issue 3374). One on
// origin/dev is refused. One that only the branch has may be removed or renamed; its text is changed with the Edit tool.
function judgeMigrations(word, ctx, removes) {
  const { value } = word;
  if (value.startsWith("~") || /[$`]/.test(value) || word.subst.length > 0) return;
  const globbed = word.dynamic && /[*?[]/.test(value);
  for (const base of ctx.bases) {
    const abs = pathFrom(base, value);
    if (abs === null) continue;
    let files = [abs];
    if (globbed) {
      const pattern = globRegExp(abs);
      files = ctx.migrationFiles().filter((file) => pattern.test(file));
    } else if (removes) {
      const folder = path.resolve(abs) + path.sep;
      files.push(...ctx.migrationFiles().filter((file) => file.startsWith(folder)));
    }
    const states = files.map((file) => ctx.migration(file));
    if (states.includes("applied")) ctx.found.push(finding("deny", value, MIGRATION_REASON));
    else if (!removes && states.includes("branch")) ctx.found.push(denyBranchMigration(value));
  }
}

// The literal paths the command writes, counted (issue 3151): a script that an earlier part of the same command writes is then
// known to be written, and a script that is written once and named twice is read as the command writes it.
function recordWritten(word, ctx) {
  // A glob (`tee dir/*.sh`) writes the files of its folder, whose text is unknown (issue 3151, round 3). The tokenizer marks a glob
  // word dynamic, so the folder is recorded before the dynamic return; a glob in a folder name records the literal folder above it.
  if (/[*?[]/.test(word.value) && word.subst.length === 0 && !/[$`]/.test(word.value)) {
    let folder = path.posix.dirname(word.value);
    while (/[*?[]/.test(folder)) folder = path.posix.dirname(folder);
    recordFolderWritten({ value: folder, dynamic: false, subst: [] }, ctx);
  }
  if (word.dynamic) return;
  // One write counts once for a path, in how many folders the shell may be (`cd /tmp && echo … > /tmp/x.sh`).
  const places = new Set([...ctx.bases].map((base) => pathFrom(base, word.value)));
  for (const abs of places) {
    if (abs === null) continue;
    ctx.written.set(abs, (ctx.written.get(abs) ?? 0) + 1);
    // Only one of several folders gets the file (`cd d && cd sub && echo … > x.sh && cd .. && bash x.sh` runs d/x.sh from the disk).
    if (places.size > 1) ctx.maybeWritten.add(abs);
  }
}

// A folder that a command fills (cp -r, rsync -a, a glob): every file below it is written with unknown text. The key ends in `/`,
// so no file path equals it (issue 3151, round 3).
const folderKey = (abs) => (abs.endsWith("/") ? abs : abs + "/");
function recordFolderWritten(word, ctx) {
  if (word.dynamic) return;
  for (const base of ctx.bases) {
    const abs = pathFrom(base, word.value);
    if (abs !== null) ctx.written.set(folderKey(abs), 1);
  }
}

// True when a folder above the file is written by the command.
function writtenFolderAbove(abs, ctx) {
  for (let dir = path.posix.dirname(abs); ; dir = path.posix.dirname(dir)) {
    if (ctx.written.has(folderKey(dir))) return true;
    if (dir === "/") return false;
  }
}

// The text a literal `echo`, `printf` or heredoc writes to a literal path (issue 3151). A path written in another way has no text.
function rememberText(target, text, ctx) {
  if (target.dynamic || target.subst.length > 0 || target.value.startsWith("&")) return;
  for (const base of ctx.bases) {
    const abs = pathFrom(base, target.value);
    if (abs !== null) ctx.writtenText.set(abs, text);
  }
}

// A heredoc whose text the shell reads as written: no `$`, backquote or backslash, so the body is literal (issue 3151).
// Only `cat` with no operand (or only `-`), alone in its pipeline, with one `>` and a quoted delimiter writes the body as it is:
// any other command in front of the body (`sed … > x.sh <<'EOF'`, `cat f - > x.sh`, `cat <<'EOF' | sed …`) leaves the file's text
// unknown, so running the file asks (issue 3151, round 3).
function recordHeredoc(body, ctx) {
  if (!body.quoted || !body.exact || /[$`\\]/.test(body.text)) return;
  let commands;
  try {
    commands = simpleCommands(tokenize(body.line));
  } catch (error) {
    if (error instanceof ParseError) return;
    throw error;
  }
  if (commands.length !== 1) return;
  const [cat] = commands;
  if (cat.pipedFrom || cat.pipesOut || cat.words.length === 0) return;
  const [head, ...operands] = cat.words;
  if (head.dynamic || head.subst.length > 0 || path.posix.basename(head.value) !== "cat") return;
  if (!operands.every((w) => !w.dynamic && w.subst.length === 0 && w.value === "-")) return;
  if (cat.redirs.length !== 1 || cat.redirs[0].dir !== ">" || cat.redirs[0].append) return;
  rememberText(cat.redirs[0].target, body.text, ctx);
}

// `echo` or `printf` with literal words: the text it writes is known (issue 3151). Options and escapes are not read here.
function recordEcho(command, ctx) {
  const [head, ...args] = command.words;
  if (!head || head.dynamic || head.subst.length > 0) return;
  const name = programOf(head.value);
  const literal = (w) => !w.dynamic && w.subst.length === 0 && !/[\\$`]/.test(w.value);
  let text = null;
  if (name === "echo" && args.every(literal) && !(args[0]?.value ?? "").startsWith("-"))
    text = args.map((w) => w.value).join(" ");
  if (name === "printf" && args.length === 1 && literal(args[0]) && !args[0].value.includes("%"))
    text = args[0].value;
  if (text === null) return;
  // Nothing may read the output (`echo x > f | sh`), and one `>` writes it: any other form leaves the text unknown (issue 3151).
  const outputs = command.redirs.filter((r) => r.dir === ">");
  if (command.pipesOut || outputs.length !== 1 || outputs[0].append) return;
  rememberText(outputs[0].target, text, ctx);
}

// The text that the command gives the file at `abs`, or null when it is not certain (issue 3151): the command writes the file once,
// names it exactly twice (the write and the run; any other mention may edit it), and fills no folder above it (`cp -r src/. dir`
// may put another file in its place).
function certainText(abs, ctx) {
  const text = ctx.writtenText.get(abs);
  if (typeof text !== "string" || ctx.written.get(abs) !== 1) return null;
  if (ctx.raw.split(path.basename(abs)).length - 1 !== 2) return null;
  return writtenFolderAbove(abs, ctx) ? null : text;
}

// A script that an earlier part of the same command writes (issue 3151). An interpreter's script passes unread, as an existing one
// does: the fingerprint layer checks what it writes. A shell's script passes only when its text is certain.
function writtenEarlier(name, file, abs, ctx, depth) {
  if (!ctx.written.has(abs)) return false;
  if (!runsFile(name)) {
    if (ctx.isGate(abs) || !outsideCheckouts(abs, ctx.checkouts)) return false;
    return judgeWrittenProgram(name, file, abs, ctx);
  }
  // A Node or Python script that a shell runs keeps today's answer: the shell does not judge its text (owner decision 2026-12-25).
  if (SCRIPT_FILE.test(file.value)) return false;
  const text = certainText(abs, ctx);
  // The text is judged as the commands it is: the gate writes here, and the rules of judgeCommand through the callback (fail
  // closed without it), as a direct command would be (issue 3151).
  if (text === null || typeof ctx.judgeWritten !== "function") return false;
  // The script runs in the folder the shell is in then, not where the command starts (`cd <main checkout>; bash /tmp/x.sh`). Too many
  // possible folders count as an unknown one (null), which gets the strictest answer.
  for (const base of ctx.bases.size > MAX_SCRIPT_FOLDERS ? [null] : ctx.bases) {
    const verdict = ctx.judgeWritten(text, base);
    if (verdict && verdict.decision !== "allow") ctx.found.push(verdict);
  }
  judgeScript(text, ctx, depth + 1);
  return true;
}
const MAX_SCRIPT_FOLDERS = 32;

// A Node or Python script that an earlier part of the command writes outside every checkout (issue 3151, owner decision 2026-12-25).
// A certain text (certainText) gets the check of inline code (`node -e`). A text the hook never read passes in the main session, as
// an existing script does; a subagent keeps the refusal. A text that the command may change after the write (it names the file again
// or fills its folder) asks in the main session and is refused for a subagent.
function judgeWrittenProgram(name, file, abs, ctx) {
  const text = certainText(abs, ctx);
  if (text !== null) {
    judgeProgramText(name, text, ctx, true);
    return true;
  }
  if (ctx.subagent) return false;
  if (typeof ctx.writtenText.get(abs) === "string")
    ctx.found.push(
      unclear(
        ctx,
        file.value,
        `This command writes ${file.value}, runs it, and names it again or fills its folder, so its text may change.`,
      ),
    );
  return true;
}

// The check of a Node or Python program's text (issue 3151): the one that judges inline code (`node -e`, `python3 -c`) and a script
// that an earlier part of the command writes. `evalFlag`: the text is code that the interpreter runs (`-e`, or a written script).
function judgeProgramText(name, text, ctx, evalFlag, herestring = null) {
  if (evalFlag && HOOK_MODULE.test(text)) ctx.found.push(denyRecord(`${name}: the hook modules`));
  // A write whose path is computed (a decoding, a join) cannot be read: the name of the file is not in the text (issue 2554).
  const joinedText = joinFragments(text);
  if (
    WRITE_TEXT.some((p) => p.test(joinedText)) &&
    /base64|fromCharCode|atob|decodeURI|String\.raw|\bjoin\(|\.reverse\(/.test(text)
  )
    ctx.found.push(askWholeTree(ctx, `${name} script with a computed path`));
  if (herestring !== null) checkWords(scriptWrites(herestring, name), ctx);
  return checkWords(scriptWrites(text, name), ctx);
}

// True when an earlier part of the command writes this path, or fills a folder above it (issue 3151).
const writtenHere = (abs, ctx) => ctx.written.has(abs) || writtenFolderAbove(abs, ctx);

// True when every command in front of a run certainly ran: a plain sequence (`a; b`, lines) or a pure `&&` chain, which stops at the
// first failure. The raw text is read, quoted code and heredoc bodies too: any other operator, a compound command, a nested shell or
// make counts as unsure, which only means that the script on disk is judged as well (issue 3151).
const MAY_SKIP =
  /[|()`]|(?:^|\s)-\w*(?:c(?=\s)|S)|--split-string|\b(?:if|then|else|elif|for|while|until|case|select|function|g?make|eval|exec|exit|return|break|continue|trap|set)\b/;
function writesForSure(raw) {
  const text = raw.replace(/\d*>&\d+/g, " ");
  if (MAY_SKIP.test(text)) return false;
  if (!text.includes("&")) return true;
  return !/[;\n]/.test(text) && !text.replaceAll("&&", " ").includes("&");
}

// The script file of a shell or an interpreter, judged in every folder the shell may be in (`echo … > x.sh; cd d; bash x.sh` runs
// d/x.sh when it exists): by the text the command writes there, else by the text on disk. A shell's text is judged as commands; an
// interpreter's file on disk is left to the fingerprint layer. False when no folder gives a text the hook can judge.
function judgeScriptText(name, file, ctx, depth) {
  const places = new Set(
    [...ctx.bases].filter((base) => base !== null).map((base) => pathFrom(base, file.value)),
  );
  let found = false;
  // A command that writes the script and may then be in a folder the hook cannot read (`echo … > x.sh; cd $D; bash x.sh`) may run
  // another file of that name, so the text it writes does not answer for the run: the caller asks besides what the loop finds.
  const elsewhere =
    ctx.bases.has(null) &&
    !path.isAbsolute(file.value) &&
    [...places].some((abs) => writtenHere(abs, ctx));
  for (const abs of places) {
    const written = writtenHere(abs, ctx);
    const judged = written && writtenEarlier(name, file, abs, ctx, depth);
    // The write may not happen (`false && echo … > x.sh; bash x.sh`): the shell then runs the text on disk, so it is judged too.
    const unsure = ctx.maybeWritten.has(abs) || !writesForSure(ctx.raw);
    // So is the text a write leaves in place (`>>`): it asks below, and a refusal of the old text still counts.
    const disk = written && runsFile(name) && (unsure || !judged) ? ctx.readScript(abs) : undefined;
    if (typeof disk === "string") judgeScript(disk, ctx, depth + 1);
    // A text on disk that cannot be read (null) has no answer: it asks below.
    if (judged && disk !== null) {
      found = true;
      continue;
    }
    // The disk holds the old text of a shell's script that the command writes in a way the hook cannot read (`>>`, cp, mv, tee,
    // sed -i, a second name): it asks.
    const text = written && runsFile(name) ? null : ctx.readScript(abs);
    if (typeof text === "string") {
      found = true;
      if (runsFile(name)) judgeScript(text, ctx, depth + 1);
    } else if (text === null && runsFile(name)) {
      ctx.found.push(
        unclear(
          ctx,
          file.value,
          `This command runs ${file.value}, and the text it runs cannot be read here${written ? " (the command writes the file)" : ""}.`,
        ),
      );
      found = true;
    }
  }
  return found && !elsewhere;
}

// Outside every checkout: the main checkout and the linked worktrees. Unknown checkouts (null) are no proof of outside.
function outsideCheckouts(abs, roots) {
  if (!Array.isArray(roots)) return false;
  return roots.every((root) => abs !== root && !abs.startsWith(root + path.sep));
}

function judgeOne(word, ctx, containsGates) {
  // Round 8 (issue 3429, review 4, minor D): checked per word too, because one command can name thousands of files.
  if (budgetOver()) throw new BudgetSpent();
  const value = word.value;
  if (RECORD_TARGET.test(value.replace(/["'\\]/g, ""))) {
    ctx.found.push(denyRecord(value));
    return;
  }
  const globbed = /[*?[]/.test(value);
  const probe = word.dynamic ? value.replace(/[*?[\]]/g, "x") : value;
  if (word.dynamic && globbed) {
    for (const base of ctx.bases) {
      if (base === null) continue;
      const pattern = path.resolve(base, value);
      if (ctx.gatePaths.some((gate) => globRegExp(pattern).test(gate))) {
        ctx.found.push(deny(value));
        return;
      }
    }
  }
  const tilde = probe.startsWith("~");
  let unknown = tilde;
  for (const base of ctx.bases) {
    const abs = tilde ? null : pathFrom(base, probe);
    if (abs === null) {
      unknown = true;
      continue;
    }
    if (ctx.isGate(abs)) return ctx.found.push(deny(value));
    if (ctx.linked(abs)) return ctx.found.push(denyLink(value));
    if (containsGates && ctx.gatesIn(abs)) return ctx.found.push(denyFolder(value));
  }
  if (word.unclear || (word.dynamic && (/[$`]/.test(probe) || word.subst.length > 0)))
    ctx.found.push(askDynamic(ctx, value));
  else if (unknown) ctx.found.push(askUnknownFolder(ctx, value));
}

// Words that a script may write: each names a file from every known folder. A word with no known folder is skipped.
function checkWords(words, ctx) {
  for (const word of words) {
    // A word a script may write is a write of unknown text (issue 3151): a shell that runs it judges the disk text no longer.
    // A program expands no shell glob, so a word of its text with a wildcard names no folder that it fills.
    if (!/[*?[]/.test(word)) recordWritten({ value: word, dynamic: false, subst: [] }, ctx);
    for (const base of ctx.bases) {
      const abs = pathFrom(base, word);
      if (abs !== null && ctx.isGate(abs)) return ctx.found.push(deny(word));
    }
  }
}

// `cd <folder>`: the folder after it is added to the folders the shell may be in, so a write later on is judged from either.
// A folder the command cannot name (a variable, a substitution, `~`, no argument, `-`) is unknown (null).
function changeFolder(args, ctx) {
  const targets = args.filter((a) => a.value !== "--" && !/^-[LPe@]+$/.test(a.value));
  const target = targets.length === 1 ? targets[0] : null;
  if (
    !target ||
    target.dynamic ||
    target.value === "" ||
    target.value === "-" ||
    target.value.startsWith("~")
  ) {
    ctx.bases.add(null);
    return;
  }
  // Every relative cd doubles the folders the shell may be in. Above the limit the rest is one unknown folder, so a long chain asks
  // and does not outlast the time the hook has. An absolute folder adds only itself and is always kept.
  const moved = new Set([...ctx.bases].map((base) => pathFrom(base, target.value)));
  if (moved.size > 1 && ctx.bases.size + moved.size > MAX_FOLDERS) ctx.bases.add(null);
  else for (const base of moved) ctx.bases.add(base);
}
const MAX_FOLDERS = 64;

// A word that the command does not know (the input of xargs, the {} of find): its target is unclear, never a known path.
const dynamicWord = (value) => ({ value, dynamic: true, subst: [], unclear: true });

// The RUN of `make heavy` is a script that runs in the folder make is in (issue 3151): `make -C <folder>` moves the folder, as a cd
// would (each -C is applied to every folder the shell may be in), and each RUN is judged like `sh -c` there. The shell's own
// folders stay as they are: make does not move the shell. All RUN texts of the command share one budget; above it the answer is no.
function judgeMakeRuns(make, ctx, depth) {
  if (!make || make.runs.length === 0) return;
  const bases = makeFolders(make, ctx.bases);
  for (const run of make.runs) {
    if (!spendRun(ctx.budget, run.value)) {
      ctx.found.push(finding("deny", "make", TOO_MANY_RUNS));
      return;
    }
    judgeScript(run.value, { ...ctx, bases: new Set(bases) }, depth + 1);
  }
}

// The folder that `cd <folder> && make …` runs make in (owner decision 2026-12-25, issue 3151). Only a cd that starts the text, from one
// known folder, and joined by `&&`: the make runs only if the cd succeeded. Any other chain keeps the folders changeFolder adds.
function joinedCdFolder(commands, k, ctx) {
  if (k !== 1 || commands[k].joinedBy !== "&&") return null;
  const cd = commands[0];
  if (cd.words[0]?.value !== "cd" || ctx.bases.size !== 1) return null;
  const targets = cd.words.slice(1).filter((a) => a.value !== "--" && !/^-[LPe@]+$/.test(a.value));
  if (targets.length !== 1 || targets[0].dynamic) return null;
  const [base] = ctx.bases;
  const value = targets[0].value;
  if (base === null || value === "" || value === "-" || value.startsWith("~")) return null;
  return pathFrom(base, value);
}

// The folders a make command runs in: the given folders, moved by its -C options; null when a folder is unknown (issue 3151).
function makeFolders(make, folders) {
  if (make.unknownFolder) return [null];
  let bases = new Set(folders);
  for (const dir of make.dirs) {
    const value = dir.value;
    const moved = (base) =>
      value === "" || value === "-" || value.startsWith("~") ? null : pathFrom(base, value);
    bases = new Set([...bases].map(moved));
  }
  return [...bases];
}

// The make targets that rewrite files (issue 3151). A subagent gets MAKE_WRITERS. The main session gets MAIN_MAKE_WRITERS outside the
// main checkout (owner decision 2026-12-25: `make ds-snapshots` in a linked worktree rewrites PNG baselines only), and MAKE_WRITERS in
// the main checkout, where a folder is unknown, or where the main checkout is not named.
function makeWriters(ctx, folders) {
  if (ctx.subagent || typeof ctx.mainCheckout !== "string") return MAKE_WRITERS;
  return folders.some((folder) => folder === null || inMainCheckout(folder, ctx))
    ? MAKE_WRITERS
    : MAIN_MAKE_WRITERS;
}

// The main checkout itself: not a linked worktree, which lies inside its folder (`/repo/.worktrees/x`).
function inMainCheckout(folder, ctx) {
  const main = ctx.mainCheckout;
  if (folder === main) return true;
  if (!folder.startsWith(main + path.sep)) return false;
  return !ctx.linkedWorktrees.some((w) => folder === w || folder.startsWith(w + path.sep));
}

// The write targets of one command, by the command's name (issue 2554).
function judgeNamed(name, args, ctx, depth, cmd) {
  const text = args.map((a) => a.value).join(" ");
  if (name === "cd" || name === "pushd") return changeFolder(args, ctx);
  if (name === "popd") return ctx.bases.add(null);
  if (name === "eval") return judgeScript(text, ctx, depth + 1);
  if (name === "osascript") {
    for (const m of text.matchAll(/do shell script\s+"((?:[^"\\]|\\.)*)"/g))
      judgeScript(m[1].replace(/\\"/g, '"'), ctx, depth + 1);
    return checkWords(scriptWrites(text, "generic"), ctx);
  }
  if ((runsFile(name) || SCRIPT_PROGRAM.test(name)) && judgeScriptFile(name, args, ctx, depth))
    return undefined;
  if (name === "make" || name === "gmake") {
    const make = makeCommand(cmd?.words ?? [{ value: "make", dynamic: false, subst: [] }, ...args]);
    const folders = cmd?.makeBase ? [cmd.makeBase] : ctx.bases;
    judgeMakeRuns(make, { ...ctx, bases: new Set(folders) }, depth);
    if (cmd) cmd.runsJudged = true;
    const writers = make ? makeWriters(ctx, makeFolders(make, folders)) : MAKE_WRITERS;
    const target = args.find((a) => writers.has(a.value));
    if (target) return ctx.found.push(askWholeTree(ctx, `make ${target.value}`));
  }
  if (SHELLS.has(name)) {
    const c = args.findIndex((a) => INLINE_CODE.test(a.value));
    if (c >= 0 && args[c + 1]) judgeScript(args[c + 1].value, ctx, depth + 1);
    else if (cmd?.redirs.some((r) => r.herestring))
      judgeScript(cmd.redirs.find((r) => r.herestring).target.value, ctx, depth + 1);
    else if (
      cmd?.pipedFrom &&
      ["echo", "printf"].includes(path.basename(cmd.pipedFrom.words[0]?.value ?? ""))
    )
      judgeScript(
        cmd.pipedFrom.words
          .slice(1)
          .map((w) => w.value)
          .join(" "),
        ctx,
        depth + 1,
      );
    return undefined;
  }
  if (name === "sed") {
    if (isInPlace("sed", args))
      fileOperands(args, SED_OPTIONS).forEach((a) => judgeTarget(a, ctx, { written: true }));
    return checkWords(captures(SED_WRITE, text), ctx);
  }
  if (name === "dd") {
    for (const a of args.filter((x) => x.value.startsWith("of=")))
      judgeTarget({ ...a, value: a.value.slice(3) }, ctx, { written: true });
    return undefined;
  }
  if (name === "find") return judgeFind(args, ctx, depth);
  if (name === "xargs") return judgeXargs(args, ctx, depth);
  if (name === "git") return judgeGit(args, ctx);
  if (["npx", "pnpx", "bunx"].includes(name)) {
    const rest = args.filter((a) => !a.value.startsWith("-"));
    if (rest.length === 0) return undefined;
    const [tool, ...toolArgs] = args.slice(args.indexOf(rest[0]));
    return judgeNamed(path.basename(tool.value), toolArgs, ctx, depth, cmd);
  }
  // `pnpm exec <tool>` and `pnpm dlx <tool>` run the tool as npx does (issue 2864); other pnpm commands fall through.
  const runner =
    name === "pnpm" ? args.findIndex((a) => a.value === "exec" || a.value === "dlx") : -1;
  const tool =
    runner < 0 ? undefined : args.slice(runner + 1).find((a) => !a.value.startsWith("-"));
  if (tool)
    return judgeNamed(
      path.basename(tool.value),
      args.slice(args.indexOf(tool) + 1),
      ctx,
      depth,
      cmd,
    );
  if (COPIES.has(name)) return judgeCopy(name, args, ctx);
  if (OUTPUT_OPTIONS.has(name)) {
    const flags = OUTPUT_OPTIONS.get(name);
    args.forEach((a, k) => {
      if (flags.includes(a.value) && args[k + 1]) judgeTarget(args[k + 1], ctx, { written: true });
      else if (a.value.startsWith(`${flags.at(-1)}=`))
        judgeTarget({ ...a, value: a.value.slice(flags.at(-1).length + 1) }, ctx, {
          written: true,
        });
    });
    return undefined;
  }
  // mv: its destination is a new text at that name, or a folder that the sources land in (issue 3151); its sources are only removed.
  if (REMOVES.has(name)) {
    const moved = name === "mv" ? destinationOf(args).dest : undefined;
    if (moved) recordFolderWritten(moved, ctx);
    if (moved) judgeLandings(args, ctx);
    return operands(args).forEach((a) =>
      judgeTarget(a, ctx, {
        containsGates: true,
        written: a === moved,
        migrations: a === moved ? "write" : "remove",
      }),
    );
  }
  // Writers of their operands (issue 3151): tee, truncate, the editors. unlink removes the file and writes nothing.
  if (WRITES_OPERANDS.has(name))
    return operands(args).forEach((a) =>
      judgeTarget(a, ctx, {
        written: name !== "unlink",
        migrations: name === "unlink" ? "remove" : "write",
      }),
    );
  // Item g of issue 3151: the cache file of `--cache-location` is written, with or without --write (`<file>` and `=<file>`).
  // With --write, prettier writes its file operands only; the value of `--config X` is read, not written.
  if (name === "prettier") {
    args.forEach((a, i) => {
      if (a.value === "--cache-location" && args[i + 1])
        judgeTarget(args[i + 1], ctx, { written: true });
      if (a.value.startsWith("--cache-location="))
        judgeTarget({ ...a, value: a.value.slice("--cache-location=".length) }, ctx, {
          written: true,
        });
    });
  }
  if (name === "prettier" && args.some((a) => a.value === "--write" || a.value === "-w"))
    return prettierFiles(args).forEach((a) => judgeTarget(a, ctx, { written: true }));
  if (name === "perl" && isInPlace("perl", args))
    fileOperands(args, PERL_OPTIONS).forEach((a) => judgeTarget(a, ctx, { written: true }));
  if (WHOLE_TREE.has(name)) return ctx.found.push(askWholeTree(ctx, name));
  if (SCRIPT_PROGRAM.test(name)) {
    const herestring = cmd?.redirs.find((r) => r.herestring)?.target.value ?? null;
    const evalFlag = args.some((a) => /^(-e|--eval|-p|--print|--input-type)/.test(a.value));
    return judgeProgramText(name, text, ctx, evalFlag, herestring);
  }
  return undefined;
}

// mv and git mv: a migration in the destination folder that a source of the same name replaces (issue 3374).
function judgeLandings(args, ctx) {
  const { dest, sources } = destinationOf(args);
  if (!dest || dest.dynamic) return;
  for (const src of sources.filter((s) => !s.dynamic)) {
    const value = path.posix.join(dest.value, path.posix.basename(src.value));
    judgeMigrations({ value, dynamic: false, subst: [] }, ctx, false);
  }
}

// cp, install, rsync, ln: the destination and the file that lands in it (a source's name in the destination folder).
function judgeCopy(name, args, ctx) {
  const { dest, sources } = destinationOf(args);
  if (!dest) return;
  const recursive = args.some(
    (a) => /^-[a-zA-Z]*[rRa]/.test(a.value) || a.value === "--recursive" || a.value === "--archive",
  );
  // ln: a hard link is a second name of the source file, and a symbolic link points at the source: both sources are judged.
  // A link is a second name of its source: a write through the new name changes the source too (issue 3151).
  if (name === "ln") for (const src of sources) judgeTarget(src, ctx, { written: true });
  judgeTarget(dest, ctx, { containsGates: recursive || name === "ln", written: true });
  if (dest.dynamic) return;
  // A copy that fills a folder (recursive, a destination written with a trailing slash, or a source whose name the hook cannot read)
  // writes every file below it, whose text is unknown: a script of that folder that the same command runs asks (issue 3151, round 3).
  const fills = recursive || /\/\.?$/.test(dest.value) || sources.some((src) => src.dynamic);
  if (fills) recordFolderWritten(dest, ctx);
  for (const src of sources) {
    if (src.dynamic) continue;
    const landing = path.posix.join(dest.value, path.posix.basename(src.value));
    judgeTarget({ value: landing, dynamic: false, subst: [] }, ctx, {
      containsGates: recursive,
      written: true,
    });
    if (fills) recordFolderWritten({ value: landing, dynamic: false, subst: [] }, ctx);
  }
}

// find -exec: the command of each exec action judged with its {} as an unknown path; -delete removes what it finds.
function judgeFind(args, ctx, depth) {
  for (let i = 0; i < args.length; i++) {
    if (args[i].value === "-delete") ctx.found.push(askWholeTree(ctx, "find -delete"));
    if (["-exec", "-execdir", "-ok", "-okdir"].includes(args[i].value)) {
      const segment = [];
      for (let j = i + 1; j < args.length && ![";", "+"].includes(args[j].value); j++)
        segment.push(args[j]);
      if (segment.length > 0)
        judgeNamed(
          path.basename(segment[0].value),
          segment.slice(1).map(asDynamicIfBrace),
          ctx,
          depth + 1,
        );
      i += segment.length + 1;
    }
  }
}

const asDynamicIfBrace = (a) => (a.value === "{}" || a.value === "{}+" ? dynamicWord(a.value) : a);

// xargs: its command is judged with the words it reads from the input as unknown operands.
function judgeXargs(args, ctx, depth) {
  let i = 0;
  while (i < args.length && args[i].value.startsWith("-"))
    i += XARGS_VALUED.has(args[i].value) ? 2 : 1;
  const command = args.slice(i);
  if (command.length === 0) return;
  const replaced = command.map(asDynamicIfBrace);
  judgeNamed(
    path.basename(replaced[0].value),
    [...replaced.slice(1), dynamicWord("<input>")],
    ctx,
    depth + 1,
  );
}

// Issue 2893: `git merge origin/dev` in a linked worktree brings reviewed dev work into the branch. It passes, also for a subagent:
// the after-bash check still compares every gate file with origin/dev and blocks a file that differs (a conflict, or a gate change
// of the branch that dev changed too). Only plain options are allowed, no other ref, no `-C` and no strategy option; the main
// checkout (or a folder that is not known) keeps the old answer, except for the one command of fastForwardsMain.
const MERGE_OPTIONS = new Set(["--ff-only", "--ff", "--no-ff", "--no-edit", "-q", "--quiet"]);
const inLinkedWorktree = (base, linked) =>
  base !== null && linked.some((top) => base === top || base.startsWith(top + path.sep));
function mergesOriginDev(args, ctx) {
  if (![...ctx.bases].every((base) => inLinkedWorktree(base, ctx.linkedWorktrees))) return false;
  const words = args.map((a) => (a.dynamic ? null : a.value));
  if (words.includes(null)) return false;
  const refs = words.filter((w) => !MERGE_OPTIONS.has(w));
  return refs.length === 1 && refs[0] === "origin/dev";
}

// Issue 3095: after its merge a ticket lead brings the main checkout to the new dev. Only this whole command passes, and only while
// dev is checked out there (`mainOnDev`). It merges what it has just fetched, so a local ref that an earlier command moved
// (`git update-ref`, a fetch with a refspec) cannot bring in another commit. The full name of the branch is needed: for the short
// name `dev`, git takes a remote tag `dev` before the branch.
const FAST_FORWARD =
  // Round 4, finding 4 (issue 3429): the folder is a plain path (`[\w./-]+`), so no substitution or space can name another folder.
  /^(?:cd ([\w./-]+) && )?git fetch (?:-q )?origin refs\/heads\/dev && git merge --ff-only FETCH_HEAD$/;
// Item c of issue 3151: the same command with `git -C <main>` in place of `cd <main> &&`; both git calls name the same folder.
const FAST_FORWARD_C =
  /^git -C ([\w./-]+) fetch (?:-q )?origin refs\/heads\/dev && git -C \1 merge --ff-only FETCH_HEAD$/;
function fastForwardsMain(raw, cwd, mainOnDev) {
  const text = raw.trim();
  const plain = FAST_FORWARD.exec(text);
  const folder = plain !== null ? (plain[1] ?? path.resolve(cwd)) : FAST_FORWARD_C.exec(text)?.[1];
  return folder !== undefined && mainOnDev !== null && folder === mainOnDev;
}

// Issue 3150: the shell of a subagent starts each call in the main checkout, so `cd <worktree> && git merge ...` was judged for both
// folders and refused. Only this whole command passes: `&&` runs the merge only after the `cd` worked, and the path must be the top
// folder of a linked worktree, letter by letter (a variable, a glob or a relative path never is).
// Issue 3430: the same merge and the same dev pull, written as the ticket lead writes them: `git merge` with plain options, after an
// optional fetch of origin (`origin` or `origin refs/heads/dev`), or `git pull --ff-only` of dev. The folder is named by `cd <folder> &&`
// or by `git -C <folder>` (both git calls of one command name the same folder) and must be a linked worktree. The whole command must
// match: a chained, another ref, a strategy or a rebase option keeps asking. The after-bash layer still compares every gate file with
// origin/dev afterwards.
const MERGE_PLAIN_OPTIONS = String.raw`(?:(?:--ff-only|--ff|--no-ff|--no-edit|-q|--quiet) )*`;
const FETCH_ORIGIN = String.raw`(?:-q )?origin(?: refs\/heads\/dev)?`;
const MERGE_IN_WORKTREE = [
  String.raw`^cd ([\w./-]+) && git merge ${MERGE_PLAIN_OPTIONS}origin\/dev$`,
  String.raw`^cd ([\w./-]+) && git fetch ${FETCH_ORIGIN} && git merge ${MERGE_PLAIN_OPTIONS}origin\/dev$`,
  String.raw`^cd ([\w./-]+) && git pull --ff-only (?:-q )?origin refs\/heads\/dev$`,
  String.raw`^git -C ([\w./-]+) merge ${MERGE_PLAIN_OPTIONS}origin\/dev$`,
  String.raw`^git -C ([\w./-]+) fetch ${FETCH_ORIGIN} && git -C \1 merge ${MERGE_PLAIN_OPTIONS}origin\/dev$`,
  String.raw`^git -C ([\w./-]+) pull --ff-only (?:-q )?origin refs\/heads\/dev$`,
].map((form) => new RegExp(form));
function mergesDevInWorktree(raw, linkedWorktrees) {
  const text = raw.trim();
  return MERGE_IN_WORKTREE.some((form) => {
    const match = form.exec(text);
    return match !== null && linkedWorktrees.includes(match[1]);
  });
}

// Round 6 (issue 3429, finding M3): no rule here reads the refs or the remote settings of git. The origin/dev record of the hook
// (gate-origin.mjs) decides which gate files may come from origin/dev, whatever a command wrote, so the ref and remote commands get
// the answer of the live guard again (m2).

// git: the subcommands that rewrite the tree are judged as a whole; the ones that write the paths they name judge those paths.
function judgeGit(args, ctx) {
  let i = 0;
  while (i < args.length && args[i].value.startsWith("-"))
    i += ["-C", "-c", "--git-dir", "--work-tree"].includes(args[i].value) ? 2 : 1;
  const sub = args[i]?.value;
  if (sub === "merge" && i === 0 && mergesOriginDev(args.slice(1), ctx)) return undefined;
  if (WHOLE_TREE_GIT.has(sub)) return ctx.found.push(askWholeTree(ctx, `git ${sub}`));
  if (GIT_PATH_OPS.has(sub)) {
    const rest = args.slice(i + 1);
    const removes = sub === "rm" || sub === "mv";
    const moved = sub === "mv" ? destinationOf(rest).dest : undefined;
    if (moved) judgeLandings(rest, ctx);
    const restores = !removes && restoresCommitted(sub, rest);
    operands(rest).forEach((a) => {
      const migrations = removes && a !== moved ? "remove" : restores ? "restore" : "write";
      judgeTarget(a, ctx, { containsGates: removes, migrations });
    });
  }
  return undefined;
}

// Whether git checkout or git restore brings back the committed text of the paths: from the index, HEAD or origin/dev. From any
// other commit it changes them (issue 3374).
const COMMITTED = new Set(["HEAD", "origin/dev"]);
function restoresCommitted(sub, args) {
  if (sub === "restore") {
    const text = args.map((a) => a.value).join(" ");
    const source = /(?:^|\s)(?:-s\s*|--source[= ])(\S+)/.exec(text)?.[1];
    return source === undefined || COMMITTED.has(source);
  }
  const first = operands(args)[0]?.value ?? "";
  return COMMITTED.has(first) || first.endsWith(".sql");
}

// One simple command: its substitutions and redirections are judged, then the command by its name.
function judgeSimple(command, ctx, depth) {
  // Round 7 (issue 3429, review 3, minor 6): the judgement of many commands can outrun the hook's time (33 s for 20000 `cp`). The
  // budget is checked per command, so a spent budget ends the judgement (run.mjs turns BudgetSpent into a deny or a block).
  if (budgetOver()) throw new BudgetSpent();
  const words = [...command.words, ...command.redirs.map((r) => r.target)];
  for (const word of words) for (const inner of word.subst) judgeScript(inner, ctx, depth + 1);
  for (const { dir, target } of command.redirs) {
    if (dir !== ">" || FD_DUPLICATE.test(target.value)) continue;
    judgeTarget(
      target.value.startsWith("&") ? { ...target, value: target.value.slice(1) } : target,
      ctx,
      { written: true },
    );
  }
  if (command.words[0]?.value === "env") {
    const split = command.words.findIndex((w) => /^(?:-[i0v]*S|--split-string)$/.test(w.value));
    if (split > 0 && command.words[split + 1])
      judgeScript(command.words[split + 1].value, ctx, depth + 1);
  }
  recordEcho(command, ctx);
  const argv = unwrap(command.words);
  if (argv.length === 0) return;
  const [head, ...args] = argv;
  // `[` and `[[` are commands like `test`, no pattern (issue 3164); with a substitution in the word the name stays unknown.
  const bracket = (head.value === "[" || head.value === "[[") && head.subst.length === 0;
  if (head.dynamic && !bracket) return args.forEach((a) => judgeTarget(a, ctx));
  // An alias defined earlier in the text stands for its value (issue 2554): `alias s=sed; s -i ...` judges `sed -i ...`.
  if (programOf(head.value) === "alias") {
    for (const a of args) {
      const eq = a.value.indexOf("=");
      if (eq > 0) ctx.aliases.set(a.value.slice(0, eq), a.value.slice(eq + 1));
    }
    return undefined;
  }
  if (ctx.aliases.has(head.value))
    return judgeScript(
      [ctx.aliases.get(head.value), ...args.map((a) => a.value)].join(" "),
      ctx,
      depth + 1,
    );
  // `env -C <folder> sed -i …` runs the program in that folder; make reads the option itself (makeCommand).
  const { dirs, unknownDir } = unwrapWords(command.words, XARGS_STOP);
  const moves = (dirs.length > 0 || unknownDir) && !makeCommand(command.words);
  const place = moves
    ? { ...ctx, bases: new Set(makeFolders({ dirs, unknownFolder: unknownDir }, [...ctx.bases])) }
    : ctx;
  return judgeNamed(programOf(head.value), args, place, depth, command);
}

// A word whose only unread part is a glob: no variable, no substitution, no home folder.
const isPlainGlob = (word) =>
  word.dynamic && word.subst.length === 0 && /^[\w./*?[\]{},@+-]+$/.test(word.value);

// A shell or an interpreter that runs a script file (issue 2554): a shell's file is judged as commands when it can be read, an
// interpreter's file is left to the fingerprint layer, and a file that cannot be read is unclear. False when the command runs
// inline code (-c, -e) or reads its input, which the other rules judge.
function judgeScriptFile(name, args, ctx, depth) {
  // awk's first operand is its program, not a file (awk -f would name one).
  if (name === "awk" || name === "gawk") return false;
  if (
    args.some(
      (a) =>
        ["-c", "-e", "--eval", "-p", "--print"].includes(a.value) ||
        /^-[a-zA-Z]*[ce]$/.test(a.value),
    )
  )
    return false;
  // A module run (`python -m pytest`) names no script file: its writes are left to the fingerprint layer. The value of an option
  // that takes one (`node --import tsx x.ts`) is no script file either (review of #2555: such runs were denied in subagents).
  if (args.some((a) => a.value === "-m")) return true;
  // The first operand is the script, whether the hook can read its name or not: an unreadable name never hands the role to the next
  // operand (`node $B/x.mjs <full path>` read the full path as the script, issue 3151, round 3). A command whose operands are all
  // unreadable keeps its answer.
  const operands = args.filter(
    (a, i) => !a.value.startsWith("-") && !VALUE_OPTIONS.has(args[i - 1]?.value),
  );
  // A plain glob of an interpreter keeps its answer: `node --test hooks/*.test.mjs rules.test.mjs` names test files.
  const file = operands.find((a) => runsFile(name) || !isPlainGlob(a));
  if (!file) return false;
  if (file.dynamic || file.subst.length > 0) {
    const next = operands
      .slice(operands.indexOf(file) + 1)
      .find((a) => !a.dynamic && a.subst.length === 0);
    if (!next) return false;
    ctx.found.push(
      unclear(
        ctx,
        file.value,
        `This command runs ${file.value}, a path the hook cannot read here (its variable is not set in this command).`,
      ),
    );
    // The unread word may be an option (`X=-x; bash $X deploy.sh`): the next operand is then the script of the shell.
    if (runsFile(name)) judgeScriptText(name, next, ctx, depth);
    return true;
  }
  if (!judgeScriptText(name, file, ctx, depth))
    ctx.found.push(
      unclear(
        ctx,
        file.value,
        `This command runs ${file.value}, whose writes cannot be read here.`,
      ),
    );
  return true;
}

// ---- Item a of issue 3151 (round 3): a name that the text sets once, as a standalone command before any use, to a literal absolute
// path, reads as that path in the write targets: `S=/repo/x; echo y > $S/f` judges `/repo/x/f`. A name the shell sets itself (PWD,
// REPLY, …), a text with a pipe, a list or a background job, and a text with a construct that can set a name out of sight (source,
// read, printf -v, let, (( )), declare -n, a function) reads no name: the target stays dynamic, and it is asked as before.
const LITERAL_PATH = /^\/[\w./-]+$/;
const LITERAL_WORD = /^[\w./-]+$/;
const NOT_STRAIGHT = /[&|({`]|\b(?:if|then|else|elif|while|until|for|case|do|function)\b/;
// Round 6 (issue 3429, finding M4): the list and the body start and end with a character that is not a blank, so a run of blanks has
// one way to match (the lazy form took 41 s for 4000 blanks), and each class is bounded at 1024 characters, so a text of 64 KB
// (the longest command that run.mjs checks) takes about 1 s at worst. The bound changes nothing for a loop that the rest of the
// judge reads: a longer list or body is not expanded, and its name stays dynamic (asked). A body of blanks only (`do ; done`, a
// bash syntax error) is no longer matched; the text then stays as written.
const LOOP =
  /(?<![\w$])for\s+([A-Za-z_]\w*)\s+in\s+([^\s;&|()`{}](?:[^;&|()`{}\n]{0,1024}[^;&|()`{}\n\s])?)\s*;\s*do\s+([^\s;&|()`{}](?:[^;&|()`{}\n]{0,1024}[^;&|()`{}\n\s])?)\s*;\s*done(?!\w)/g;
// Names the shell sets itself (bash(1)); any name that starts with BASH or COMP is set by the shell too.
const SHELL_SET = new Set([
  "PWD",
  "OLDPWD",
  "REPLY",
  "_",
  "MAPFILE",
  "COPROC",
  "OPTARG",
  "OPTIND",
  "OPTERR",
  "RANDOM",
  "SRANDOM",
  "SECONDS",
  "EPOCHSECONDS",
  "EPOCHREALTIME",
  "LINENO",
  "UID",
  "EUID",
  "PPID",
  "GROUPS",
  "DIRSTACK",
  "PIPESTATUS",
  "FUNCNAME",
  "HOSTNAME",
  "HOSTTYPE",
  "MACHTYPE",
  "OSTYPE",
  "SHELLOPTS",
  "IFS",
  "HISTCMD",
  "COLUMNS",
  "LINES",
  "CDPATH",
  "HOME",
]);
const SHELL_SET_PREFIX = /^(BASH|COMP)/;
const OUT_OF_SIGHT = new RegExp(
  [
    String.raw`(?<![\w$.-])(?:source|eval|read|mapfile|readarray|getopts|let|local|typeset|unset|trap|alias|select|function)(?![\w-])`,
    String.raw`(?<![\w$.-])\.(?=\s)`,
    String.raw`\bprintf\s+-v\b`,
    String.raw`\bdeclare\s+-\w*n`,
    String.raw`\(\(`,
    String.raw`\$\{\w+:?=`,
    String.raw`\(\s*\)\s*\{`,
    // Round 4, finding 2 (issue 3429): `{NAME}>` sets NAME to a descriptor number, and `[[ … -eq … ]]` evaluates its operands as
    // arithmetic (an operand `S=5` assigns S). An array subscript with `$` is arithmetic too (`${a[$k]}`).
    String.raw`\{[A-Za-z_]\w*\}(?=\s*[<>])`,
    String.raw`\[\[[^\n]*\s-(?:eq|ne|lt|le|gt|ge)(?![\w-])`,
    String.raw`\w\[[^\]\n]*\$`,
  ].join("|"),
);
// Round 4, finding 3 (issue 3429): a command that can move or copy a link from a checkout to a path outside it (`mv`, `ln`, an archive
// or a recursive or link copy). A name is not resolved across such a command, as the path it names may be a link into a checkout.
const LINK_MAKERS =
  /(?<![\w.-])(?:ln|mv|rsync|tar|bsdtar|cpio|unzip|7z|unrar)(?![\w.-])|(?<![\w.-])cp\b[^\n;&|]*\s-[a-zA-Z]*[adlPRrs]|--archive|--recursive|--link|--symbolic-link|--no-dereference/;
// A pipe, a list (&& ||) or a background job (a lone &, not 2>&1 or &>) in the text: the name's order is not straight.
const LIST_OR_BACKGROUND = /&&|\||(?<![>&])&(?![>&])/;

// Builtins that can set a name the text does not spell (`read "$n"`, `export "$(cat f)"`, `wait -p $'\x53'`), that run a text as shell
// code, or that run such a builtin (`builtin read "$n"`). Judged on the words without their quotes, so `e\val` and `'ev'al` count too.
const HIDDEN_SETTERS = new Set([
  ".",
  "source",
  "eval",
  "read",
  "mapfile",
  "readarray",
  "getopts",
  "let",
  "local",
  "declare",
  "typeset",
  "export",
  "readonly",
  "unset",
  "trap",
  "alias",
  "select",
  "function",
  "coproc",
  "builtin",
  "command",
  "exec",
  "enable",
  "compgen",
  "fc",
  "bind",
  "wait",
]);
const BEFORE_COMMAND = new Set([
  "if",
  "then",
  "else",
  "elif",
  "while",
  "until",
  "do",
  "!",
  "{",
  "time",
  "-p",
]);

// True when a simple command may set a name out of sight: its command word is one of HIDDEN_SETTERS, `printf -v`, or not plain text.
function maySetHiddenName({ words }) {
  let k = 0;
  while (
    k < words.length &&
    (ASSIGNMENT.test(words[k].value) || BEFORE_COMMAND.has(words[k].value))
  )
    k++;
  const [head, first] = words.slice(k);
  if (!head || head.value === "[" || head.value === "[[") return false;
  if (head.dynamic || !/^[\w./+-]+$/.test(head.value)) return true;
  if (HIDDEN_SETTERS.has(head.value)) return true;
  return (
    head.value === "printf" &&
    first !== undefined &&
    (first.dynamic || first.value.startsWith("-v"))
  );
}

const countOf = (text, pattern) => (text.match(new RegExp(pattern, "g")) ?? []).length;

// The value of a name set by the one standalone assignment of the text, or null.
function literalValue(text, name) {
  const at = text.search(new RegExp(`(?<![\\w$])${name}=`));
  const use = text.search(new RegExp(`\\$\\{?${name}(?!\\w)`));
  if (countOf(text, `(?<![\\w$\\{])${name}(?!\\w)`) !== 1 || at < 0) return null;
  if ((use >= 0 && use < at) || NOT_STRAIGHT.test(text.slice(0, at))) return null;
  const set = simpleCommands(tokenize(text)).find(
    (c) =>
      c.words.length === 1 &&
      c.redirs.length === 0 &&
      !c.words[0].dynamic &&
      // `'S=/tmp/x'` is a command of that name, not an assignment (review 1).
      !c.words[0].quotedName &&
      c.words[0].value.startsWith(`${name}=`),
  );
  const value = set?.words[0].value.slice(name.length + 1);
  return value !== undefined && LITERAL_PATH.test(value) ? value : null;
}

// `$NAME` and `${NAME}` replaced by the value where the shell expands them: not inside single quotes, not after a backslash.
function substituteName(text, name, value) {
  const use = new RegExp(`^\\$(?:\\{${name}\\}|${name}(?!\\w))`);
  let out = "";
  let quote = null;
  for (let i = 0; i < text.length;) {
    const c = text[i];
    const m = c === "$" && quote !== "'" ? use.exec(text.slice(i)) : null;
    if (m) {
      out += value;
      i += m[0].length;
      continue;
    }
    if (quote !== "'" && c === "\\") {
      out += text.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (c === "'" && quote === null) quote = "'";
    else if (c === "'" && quote === "'") quote = null;
    else if (c === '"' && quote !== "'") quote = quote === '"' ? null : '"';
    out += c;
    i++;
  }
  return out;
}

// `for NAME in WORDS; do BODY; done` with literal words and a one-command body: the body once per word, in place of the loop.
function expandLoops(text) {
  return text.replace(LOOP, (whole, name, list, body) => {
    const words = list.trim().split(/\s+/);
    const uses = `\\$\\{?${name}(?!\\w)`;
    const headers = countOf(text, `(?<![\\w$\\{])${name}(?!\\w)`);
    if (headers !== 1 || !words.every((w) => LITERAL_WORD.test(w))) return whole;
    if (SHELL_SET.has(name) || SHELL_SET_PREFIX.test(name)) return whole;
    if (countOf(text, uses) !== countOf(body, uses)) return whole;
    return words.map((w) => substituteName(body, name, w)).join("; ");
  });
}

const MAX_LITERAL_NAMES = 32;

// The text with its literal loops expanded and its literal names replaced. A text that a construct of OUT_OF_SIGHT or a list makes
// unstraight is returned without any replacement (issue 3151, round 3).
function resolveLiterals(text, raw, ctx) {
  // `${!n:=x}` sets the name that n holds, also inside a heredoc body. A quote in a comment turns the quote count of
  // substituteName around.
  // Round 4 (issue 3429): `$((` and `$[` in the raw text also cover the heredoc bodies, which OUT_OF_SIGHT does not read; LINK_MAKERS
  // (finding 3) keeps a link out of the names.
  if (
    OUT_OF_SIGHT.test(text) ||
    /\$\{!|\$\[|\$\(\(/.test(raw) ||
    LINK_MAKERS.test(text) ||
    /(?:^|[\s;])#[^\n]*['"]/.test(text)
  )
    return text;
  if (simpleCommands(tokenize(text)).some(maySetHiddenName)) return text;
  let out = expandLoops(text);
  if (LIST_OR_BACKGROUND.test(out)) return resolveLeading(out, text, ctx);
  // Only a name that is set and used can be replaced. Each one reads the whole text again, so a text with too many of them stays as
  // it is, and its targets ask (review 1: 400 names took longer than the hook may run).
  const used = new Set([...out.matchAll(/\$\{?([A-Za-z_]\w*)/g)].map((m) => m[1]));
  const names = [...new Set(out.match(/(?<![\w$])[A-Za-z_]\w*(?==)/g) ?? [])].filter((name) =>
    used.has(name),
  );
  if (names.length > MAX_LITERAL_NAMES) return out;
  for (const name of names) {
    if (SHELL_SET.has(name) || SHELL_SET_PREFIX.test(name)) continue;
    // With a substitution in the text, a quote inside `"$(…)"` starts anew, which substituteName does not follow.
    if (/\$\(|`/.test(out) && new RegExp(`'[^'\\n]*\\$\\{?${name}(?!\\w)[^'\\n]*'`).test(out))
      continue;
    const value = literalValue(out, name);
    if (value !== null) out = substituteName(out, name, value);
  }
  return out;
}

// Issue 3429: a name that a plain assignment sets in the leading statements of a command with `&&`, `;` or lines is replaced too
// (`d=/x && mkdir -p "$d" && cat > "$d/f"`). The leading statements are literal assignments, each joined to the one before by `;`,
// `&&` or a line (the first one starts the text), so the shell sets the name before any other command runs. Its value is a literal
// absolute path outside every checkout, with the links of its existing part followed (ctx.realPath), and every other word of the
// text that names the value is a literal path of that kind too. A background job, `ln`, IFS, a second mention of the name or a hidden
// setter keeps the names as they are: their targets ask, as before.
const LEADING_JOINS = new Set([";", "&&", "\n"]);
const BACKGROUND = /(?<![>&])&(?![>&])/;
function leadingAssignments(commands) {
  const run = [];
  for (const [k, command] of commands.entries()) {
    if (k === 0 ? command.joinedBy != null : !LEADING_JOINS.has(command.joinedBy)) break;
    if (command.words.length !== 1 || command.redirs.length > 0) break;
    const [word] = command.words;
    const plain =
      !command.pipedFrom &&
      !command.pipesOut &&
      !word.dynamic &&
      word.subst.length === 0 &&
      !word.quotedName &&
      ASSIGNMENT.test(word.value) &&
      !/[$`]/.test(word.value);
    if (!plain) break;
    run.push(command);
  }
  return run;
}

// True when a path is absolute and outside every checkout, with its links followed; unknown checkouts answer no.
function outsideChecked(abs, ctx) {
  if (typeof ctx.realPath !== "function" || !path.isAbsolute(abs)) return false;
  return outsideCheckouts(ctx.realPath(abs), ctx.checkouts);
}

const hasDotDot = (value) => /(^|\/)\.\.(\/|$)/.test(value);

// The value that a leading assignment gives the name, when it is provably that value (null otherwise).
function leadingValue(name, text, commands, ctx) {
  const set = leadingAssignments(commands).find((c) => c.words[0].value.startsWith(`${name}=`));
  if (set === undefined || countOf(text, `(?<![\\w$\\{])${name}(?!\\w)`) !== 1) return null;
  const value = set.words[0].value.slice(name.length + 1);
  if (!LITERAL_PATH.test(value) || hasDotDot(value) || !outsideChecked(value, ctx)) return null;
  return value;
}

// Every word of the replaced text that names the value is a literal path outside the checkouts (`cd "$S"`, `bash "$S/x.sh"`).
function namesStayOutside(text, name, value, ctx) {
  const words = simpleCommands(tokenize(text)).flatMap((c) => [
    ...c.words,
    ...c.redirs.map((r) => r.target),
  ]);
  return words.every(
    (word) =>
      !word.value.includes(value) ||
      word.value.startsWith(`${name}=`) ||
      (!word.dynamic &&
        word.subst.length === 0 &&
        !hasDotDot(word.value) &&
        outsideChecked(word.value, ctx)),
  );
}

// The text of a list with the names that its leading assignments set replaced (issue 3429). Without that proof the text stays as
// resolveLiterals left it.
function resolveLeading(out, text, ctx) {
  if (!Array.isArray(ctx?.checkouts) || typeof ctx.realPath !== "function") return out;
  if (BACKGROUND.test(text) || /\bIFS\b/.test(text) || /(?<![\w.-])ln(?![\w.-])/.test(text))
    return out;
  const used = new Set([...out.matchAll(/\$\{?([A-Za-z_]\w*)/g)].map((m) => m[1]));
  const names = [...new Set(out.match(/(?<![\w$])[A-Za-z_]\w*(?==)/g) ?? [])].filter(
    (name) => used.has(name) && !SHELL_SET.has(name) && !SHELL_SET_PREFIX.test(name),
  );
  if (names.length > MAX_LITERAL_NAMES) return out;
  const commands = simpleCommands(tokenize(text));
  let resolved = out;
  for (const name of names) {
    // The same quote rule as resolveLiterals: a quote inside `"$(…)"` starts anew, which substituteName does not follow.
    if (
      /\$\(|`/.test(resolved) &&
      new RegExp(`'[^'\\n]*\\$\\{?${name}(?!\\w)[^'\\n]*'`).test(resolved)
    )
      continue;
    const value = leadingValue(name, text, commands, ctx);
    if (value === null) continue;
    const replaced = substituteName(resolved, name, value);
    if (namesStayOutside(replaced, name, value, ctx)) resolved = replaced;
  }
  return resolved;
}
// ---- end of the item a block ----

// The text of a command line: every simple command in order, then the heredoc bodies that a shell or a script runs. A body is
// judged by the line that starts it (`python3 - <<EOF`, `cat <<EOF | sh`).
function judgeScript(raw, ctx, depth) {
  if (depth > MAX_DEPTH) throw new ParseError("nested too deep");
  const split = splitHeredocs(raw);
  const bodies = split.bodies;
  const text = resolveLiterals(split.text, raw, ctx);
  for (const body of bodies) recordHeredoc(body, ctx);
  const commands = simpleCommands(tokenize(text));
  commands.forEach((command, k) => {
    command.makeBase = joinedCdFolder(commands, k, ctx);
  });
  for (const command of commands) judgeSimple(command, ctx, depth);
  // The RUN texts that judgeSimple has not judged: those set outside the make commands (`export RUN=…; make heavy`), and those of a
  // make behind a program it does not look through. Each is judged once per set of folders that the make commands run in, not once
  // per make command (issue 3151, round 3 and review 1).
  const { makes, shared } = heavyRuns(commands.map((c) => c.words));
  const judged = new Set();
  for (const make of makes) {
    const { makeBase, runsJudged } = commands[make.at];
    const at = makeBase ? [makeBase] : [...ctx.bases];
    const folders = makeFolders(make, at).map(String).sort().join("\n");
    const runs = (runsJudged ? shared : [...make.runs, ...shared]).filter(
      (run) => !judged.has(`${run.value}\n${folders}`),
    );
    for (const run of runs) judged.add(`${run.value}\n${folders}`);
    judgeMakeRuns({ ...make, runs }, { ...ctx, bases: new Set(at) }, depth);
  }
  for (const body of bodies) {
    const words = body.line.split(/[\s;&|()`$<>"']+/);
    if (words.some((w) => SHELLS.has(w) || w === "eval" || w === "source"))
      judgeScript(body.text, ctx, depth + 1);
    if (words.some((w) => SCRIPT_PROGRAM.test(w)))
      checkWords(scriptWrites(body.text, "generic"), ctx);
    if (words.includes("sed")) checkWords(captures(SED_WRITE, body.text), ctx);
  }
}

// The verdict for a Bash command: null when it writes no gate file, else { decision, reason, file }. A deny wins over an ask.
// `cwd` is the folder the shell is in. `isGate(absolutePath)` answers for a gate file (case-corrected, links followed). `opts`:
// subagent (the actor), gatesIn(absolutePath) (a folder holds gate files), linked(absolutePath) (a hard link), gatePaths (the gate
// files as absolute paths, for globs), linkedWorktrees (the linked worktrees as absolute paths), mainOnDev (the main checkout
// while dev is checked out there).
export function bashGateWrite(raw, cwd, isGate, opts = {}) {
  if (fastForwardsMain(raw, cwd, opts.mainOnDev ?? null)) return null;
  if (mergesDevInWorktree(raw, opts.linkedWorktrees ?? [])) return null;
  const ctx = {
    bases: new Set([path.resolve(cwd)]),
    isGate,
    found: [],
    subagent: opts.subagent === true,
    gatesIn: opts.gatesIn ?? (() => false),
    linked: opts.linked ?? (() => false),
    // The state of a migration ("applied", "branch" or null) and the migration files on disk (issue 3374).
    migration: opts.migration ?? (() => null),
    migrationFiles: opts.migrationFiles ?? (() => []),
    gatePaths: opts.gatePaths ?? [],
    // The linked worktrees of the repository as absolute paths (issue 2893): where `git merge origin/dev` passes.
    linkedWorktrees: opts.linkedWorktrees ?? [],
    // The text of a script file that the command runs: undefined when it is missing, null when it cannot be read.
    readScript: opts.readScript ?? (() => undefined),
    aliases: new Map(),
    // The work left for the RUN texts of make commands, shared by every level of the command (issue 3151, review 1).
    budget: runBudget(),
    // What the command writes (issue 3151): the literal paths with their count, the text of a literal write, and the command text.
    written: new Map(),
    writtenText: new Map(),
    maybeWritten: new Set(),
    raw,
    // The main checkout and the linked worktrees as absolute paths; null when unknown, and then nothing counts as outside.
    checkouts: opts.checkouts ?? null,
    // The path with the links of its existing part followed (issue 3429); without it no name resolves through a list.
    realPath: opts.realPath ?? null,
    // The main checkout as an absolute path (issue 3151, owner decision 2026-12-25): `make ds-snapshots` asks there only.
    mainCheckout: opts.mainCheckout ?? null,
    // The rules of judgeCommand for a text a shell runs (a callback from run.mjs; a missing one makes such a script ask).
    judgeWritten: opts.judgeWritten ?? null,
  };
  if (/(^|[;&|(\s])(source|\.)\s+<\(/.test(raw))
    ctx.found.push(askWholeTree(ctx, "source of a process substitution"));
  try {
    judgeScript(raw, ctx, 0);
  } catch (error) {
    if (!(error instanceof ParseError)) throw error;
    // The writes cannot be seen: a gate file named in the text is refused, and nothing else is.
    for (const word of raw.split(CANDIDATE_SPLIT).filter(Boolean))
      for (const base of ctx.bases) {
        const abs = pathFrom(base, word);
        if (abs !== null && isGate(abs)) return denyUnreadable(word);
      }
  }
  return ctx.found.find((f) => f.decision === "deny") ?? ctx.found[0] ?? null;
}
