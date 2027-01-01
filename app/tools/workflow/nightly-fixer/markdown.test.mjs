// US-QG-02 (issue 2670): the text the agent wrote goes into issues and pull requests without mentions or closing keywords.
import test from "node:test";
import assert from "node:assert/strict";
import { ZWSP, fence, neutralise } from "./markdown.mjs";

test("US-QG-02: a mention in agent text does not notify anyone", () => {
  const out = neutralise("ask @someone and @org/team");
  assert.equal(out.includes("@someone"), false);
  assert.ok(out.includes(`@${ZWSP}someone`));
});

test("US-QG-02: a closing keyword in agent text cannot close an issue", () => {
  const out = neutralise("this closes #2670 and fixes #12");
  assert.equal(/closes #\d/i.test(out), false);
  assert.equal(/fixes #\d/i.test(out), false);
  assert.ok(out.includes(`#${ZWSP}2670`));
});

test("US-QG-02: text without mentions or references is returned unchanged", () => {
  assert.equal(
    neutralise("plain words, a path app/x.ts and 10 % of 2"),
    "plain words, a path app/x.ts and 10 % of 2",
  );
});

test("US-QG-02: a fence is longer than any backtick run in the text", () => {
  const wrapped = fence("a ``` block and a ```` block");
  const opening = wrapped.split("\n")[0];
  assert.equal(opening, "`````");
  assert.ok(wrapped.endsWith("`````"));
  assert.equal(fence("no ticks").split("\n")[0], "```");
});
