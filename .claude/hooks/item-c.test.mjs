// US-QG-07, issue 3151, item c: `git -C <main> fetch … && git -C <main> merge --ff-only FETCH_HEAD` brings the main checkout to dev, as the
// `cd <main> && …` form does (issue 3095). Other merges, other folders and a main checkout that is not on dev keep the question.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bashGateWrite } from "./bash-writes.mjs";

const MAIN = "/repo";
const WT = "/repo/.worktrees/x";
const CWD = "/repo/.worktrees/x"; // a linked worktree: the shell of a subagent starts in the main checkout, see the options below
const isGate = (p) =>
  (p.startsWith("/repo/.claude/") && !p.endsWith(".test.mjs")) || p === "/repo/Makefile";
const rulesOfText = () => null;
const verdict = (command, { subagent = false, mainOnDev = MAIN, cwd = CWD } = {}) =>
  bashGateWrite(command, cwd, isGate, {
    subagent,
    checkouts: [MAIN, WT],
    judgeWritten: rulesOfText,
    readScript: () => undefined,
    mainOnDev,
    linkedWorktrees: [WT],
  });
const decision = (command, options) => verdict(command, options)?.decision ?? null;
const FETCH = "git -C /repo fetch -q origin refs/heads/dev";

test("US-QG-07, issue 3151: git -C main fetch and merge --ff-only FETCH_HEAD pass when main is on dev (item c)", () => {
  assert.equal(verdict(`${FETCH} && git -C /repo merge --ff-only FETCH_HEAD`), null);
  assert.equal(
    verdict(`${FETCH} && git -C /repo merge --ff-only FETCH_HEAD`, { subagent: true }),
    null,
  );
});

test("US-QG-07, issue 3151: the same form that merges origin/dev is still refused (item c twin)", () => {
  assert.notEqual(decision(`${FETCH} && git -C /repo merge --ff-only origin/dev`), null);
});

test("US-QG-07, issue 3151: a merge into another folder than the one fetched is still refused (item c twin)", () => {
  assert.notEqual(decision(`${FETCH} && git -C /other merge --ff-only FETCH_HEAD`), null);
});

test("US-QG-07, issue 3151: the form in a linked worktree is still refused (item c twin)", () => {
  const worktree = `git -C ${WT} fetch -q origin refs/heads/dev && git -C ${WT} merge --ff-only FETCH_HEAD`;
  assert.notEqual(decision(worktree), null);
});

test("US-QG-07, issue 3151: a merge of FETCH_HEAD without its fetch, or without --ff-only, is still refused (item c twin)", () => {
  assert.notEqual(decision("git -C /repo merge --ff-only FETCH_HEAD"), null);
  assert.notEqual(decision(`${FETCH} && git -C /repo merge FETCH_HEAD`), null);
});

test("US-QG-07, issue 3151: with the main checkout not on dev the form is still refused (item c twin)", () => {
  assert.notEqual(
    verdict(`${FETCH} && git -C /repo merge --ff-only FETCH_HEAD`, { mainOnDev: null }),
    null,
  );
});
