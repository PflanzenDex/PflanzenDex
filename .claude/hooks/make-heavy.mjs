// The command that `make heavy RUN="<command>"` runs (US-QG-07, issue 3151). The heavy target runs RUN with `bash -c` in the folder
// make is in (`make -C <folder>` moves it), so the hook judges RUN as it judges a direct command: the Bash net (rules.mjs), the
// main checkout guard (main-checkout.mjs) and the gate-file writes (bash-writes.mjs) each take the text from here. Pure.
import { tokenize } from "./shell-words.mjs";
import { unwrapWords } from "./wrappers.mjs";

// The make words of the RUN variable in any assignment form: RUN=, RUN:=, RUN::=, RUN:::=, RUN+=, RUN?=, RUN!= and RAW_RUN (a
// command-line value overrides the Makefile's, so both are run text).
const RUN_ASSIGN = /^(RAW_RUN|RUN)(:{1,3}=|[+?!]?=)/;
// Make options whose value is the next word (`-f file`) or the rest of the word (`-ffile`).
const SHORT_WITH_VALUE = "CfIoWE";
const LONG_WITH_VALUE =
  /^--(directory|file|makefile|include-dir|old-file|assume-old|what-if|new-file|assume-new|eval)(=|$)/;
const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const MAKE = /(^|\/)g?make$/;

// The simple commands of a text, each as its words (redirections and their targets left out). Throws ParseError when the text
// cannot be read; the caller then answers as for a direct command that cannot be read.
export function simpleWordLists(text) {
  const lists = [];
  let words = [];
  const tokens = tokenize(text);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.redir) {
      if (tokens[i + 1] && tokens[i + 1].op === undefined && !tokens[i + 1].redir) i++;
    } else if (t.op !== undefined) {
      if (words.length > 0) lists.push(words);
      words = [];
    } else {
      words.push(t);
    }
  }
  if (words.length > 0) lists.push(words);
  return lists;
}

// The run text of a RUN or RAW_RUN assignment word, or null when the word is no such assignment.
function runOf(word) {
  const m = RUN_ASSIGN.exec(word.value);
  return m ? { ...word, value: word.value.slice(m[0].length) } : null;
}

// The run texts that the words of one simple command set.
export const runTexts = (words) => words.map(runOf).filter(Boolean);

// The make command of one simple command (its words, wrappers and env assignments included): null when it is no make command,
// else { runs, dirs, unknownFolder }. runs are the RUN values (the text the heavy target runs), dirs the folders the command moves
// to in order (`env -C`, then `make -C`), and unknownFolder is true when a word the hook cannot read may be a folder (then the folder
// of the runs is unknown). A value whose substitution the hook cannot read keeps the text outside the substitution.
export function makeCommand(words) {
  const runs = [];
  const dirs = [];
  let unknownFolder = false;
  const { words: rest, dirs: wrapperDirs, unknownDir } = unwrapWords(words);
  // Leading assignments (`RUN="..." make heavy`, `env RUN=x make heavy`) come before the make word and are its RUN.
  for (const w of words.slice(0, words.length - rest.length)) {
    const run = runOf(w);
    if (run) runs.push(run);
  }
  const head = rest[0];
  if (!head || head.dynamic || head.subst.length > 0 || !MAKE.test(head.value)) return null;
  dirs.push(...wrapperDirs);
  if (unknownDir) unknownFolder = true;
  const args = rest.slice(1);
  for (let k = 0; k < args.length; k++) {
    const a = args[k];
    const v = a.value;
    const run = runOf(a);
    if (run) {
      // A make variable: RUN is the text the heavy target runs; the other variables change neither the folder nor the run.
      runs.push(run);
      continue;
    }
    if (ASSIGNMENT.test(v)) continue;
    if (a.dynamic || a.subst.length > 0) {
      // A word the hook cannot read may be an option such as -C: the folder is unknown from here on.
      unknownFolder = true;
      continue;
    }
    if (v.startsWith("--")) {
      const long = LONG_WITH_VALUE.exec(v);
      if (!long) continue;
      let value = null;
      if (long[2] === "=")
        value = { value: v.slice(long[0].length), dynamic: a.dynamic, subst: [] };
      else if (args[k + 1]) value = args[++k];
      if (long[1] !== "directory") continue;
      if (value === null || value.dynamic || value.subst.length > 0) unknownFolder = true;
      else dirs.push(value);
      continue;
    }
    if (v.startsWith("-") && v.length > 1) {
      // A cluster of short options: -C takes the rest of the word or the next word; -j and -l take only an attached value.
      for (let c = 1; c < v.length; c++) {
        const letter = v[c];
        if (letter === "j" || letter === "l") break;
        if (!SHORT_WITH_VALUE.includes(letter)) continue;
        const rest = v.slice(c + 1);
        let value = null;
        if (rest !== "") value = { value: rest, dynamic: false, subst: [] };
        else if (args[k + 1]) value = args[++k];
        if (letter !== "C") break;
        if (value === null || value.dynamic || value.subst.length > 0) unknownFolder = true;
        else dirs.push(value);
        break;
      }
    }
  }
  return { runs, dirs, unknownFolder };
}

// The work that the RUN texts of one command may cause (issue 3151): RUN texts that nest further makes multiply with every level, and
// a hook that reaches its time limit gives no answer, which lets the command pass. Each judged RUN costs its length and a fixed
// share, so about 200 short ones fit; a command above that is refused.
const RUN_BUDGET = 100_000;
const RUN_SHARE = 500;
export const runBudget = () => ({ left: RUN_BUDGET });
export function spendRun(budget, text) {
  budget.left -= text.length + RUN_SHARE;
  return budget.left >= 0;
}
export const TOO_MANY_RUNS =
  "This command holds more make RUN texts than the hook can judge in time. Split it into several commands (US-QG-07, issue 3151).";

// The run texts of a command that runs make (issue 3151). lists are the simple word lists of the whole command. `makes` are its make
// commands as makeCommand reads them, each with `at`, its place in the lists, and with the RUN values of its own words. `shared` are
// the values of the RUN and RAW_RUN assignments outside the make commands (`export RUN=…; make heavy`, `declare -x RUN=…`): each
// make command may run them. A value that is written several times is listed once. Both are empty when the command runs no make.
export function heavyRuns(lists) {
  const makes = [];
  const shared = new Map();
  lists.forEach((words, at) => {
    const make = makeCommand(words);
    if (make) {
      makes.push({ ...make, at });
      return;
    }
    for (const run of runTexts(words)) shared.set(run.value, run);
  });
  return { makes, shared: makes.length === 0 ? [] : [...shared.values()] };
}
