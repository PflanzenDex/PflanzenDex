// The words that run the command after them (US-QG-07, issue 3151): one table for the direct command and for the RUN of
// `make heavy`, so that `timeout 600 make heavy RUN="…"` is judged as `timeout 600 …` is. unwrapWords also returns the folders
// that `env -C DIR` moves the command to, in order (dirs), and whether one of them is unreadable (unknownDir). Pure.

// Shell words that open a compound command (`{ cat x; }`, `if cat x; then`). They run nothing themselves.
export const COMPOUND = new Set([
  "{",
  "}",
  "!",
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "do",
  "done",
  "while",
  "until",
]);

export const WRAPPERS = new Set([
  "sudo",
  "doas",
  "env",
  "command",
  "builtin",
  "exec",
  "nohup",
  "time",
  "nice",
  "ionice",
  "timeout",
  "stdbuf",
  "caffeinate",
  "setsid",
  "strace",
  "watch",
  "parallel",
  "script",
  "flock",
  "xargs",
]);

// Wrappers whose first operand is no command (a lock file, a typescript file).
export const ONE_OPERAND_WRAPPERS = new Set(["flock", "script"]);

// Options of a wrapper that take the next word as their value. (`time -p` is a flag; `sudo -p prompt` takes a value.)
// env's -C (the folder) is read by unwrapWords, not listed here.
export const VALUED_WRAPPER_OPTIONS = {
  sudo: new Set(["-u", "-g", "-C", "-h", "-p", "-r", "-t", "-U"]),
  doas: new Set(["-u", "-C"]),
  env: new Set(["-u", "--unset"]),
  timeout: new Set(["-s", "-k"]),
  nice: new Set(["-n"]),
  ionice: new Set(["-c", "-n", "-p", "-P", "-u"]),
  stdbuf: new Set(["-i", "-o", "-e"]),
  strace: new Set(["-o", "-e", "-p", "-s"]),
  watch: new Set(["-n", "-d"]),
  flock: new Set(["-w", "-E"]),
  xargs: new Set([
    "-a",
    "--arg-file",
    "-d",
    "--delimiter",
    "-E",
    "-I",
    "-L",
    "-n",
    "-P",
    "-s",
    "--max-args",
    "--max-procs",
    "--max-chars",
  ]),
};

const ASSIGNMENT = /^[A-Za-z_]\w*=/;
// env's folder: -C DIR, -CDIR, --chdir DIR, --chdir=DIR, and a cluster that ends in C (-iC DIR).
const ENV_CHDIR = /^(-[A-Za-z]*C|--chdir(=|$))/;
const NUMBER_OR_FLAG = /^(-|\d+(\.\d+)?[smhd]?$)/;

// The command the words run, after its wrappers. Words are the tokens of shell-words.mjs ({ value, dynamic, subst }).
// stopAt: wrapper words where the unwrap stops and the wrapper is the command (bash-writes judges xargs itself, as its input is
// unknown); null unwraps every wrapper.
export function unwrapWords(words, stopAt = null) {
  const dirs = [];
  let unknownDir = false;
  let i = 0;
  let wrapped = false;
  let wrapper = null;
  let operands = 0;
  while (i < words.length) {
    const { value, dynamic } = words[i];
    if (!dynamic && ASSIGNMENT.test(value)) i++;
    else if (!dynamic && value === "function" && !wrapped) i += 2;
    else if (wrapped && operands > 0 && !value.startsWith("-")) {
      operands--;
      i++;
    } else if (wrapped && wrapper === "env" && !dynamic && ENV_CHDIR.test(value)) {
      if (value.startsWith("--chdir=")) {
        dirs.push({ value: value.slice("--chdir=".length), dynamic: false, subst: [] });
        i++;
      } else if (value.endsWith("C") || value === "--chdir") {
        // The folder is the next word.
        const next = words[i + 1];
        if (!next || next.dynamic || next.subst.length > 0) unknownDir = true;
        else dirs.push(next);
        i += 2;
      } else {
        // -CDIR: the folder is the rest of the word.
        dirs.push({ value: value.slice(value.indexOf("C") + 1), dynamic: false, subst: [] });
        i++;
      }
    } else if (wrapped && VALUED_WRAPPER_OPTIONS[wrapper]?.has(value)) i += 2;
    else if (wrapped && NUMBER_OR_FLAG.test(value)) i++;
    else if (!dynamic && !stopAt?.has(value) && (COMPOUND.has(value) || WRAPPERS.has(value))) {
      wrapped = WRAPPERS.has(value);
      wrapper = wrapped ? value : null;
      if (ONE_OPERAND_WRAPPERS.has(value)) operands = 1;
      i++;
    } else break;
  }
  return { words: words.slice(i), dirs, unknownDir };
}
