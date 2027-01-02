// US-QG-02 (issue 2670): the texts the publish job writes. Agent text stays inside a fence, and the pull request says who reviews it.
import test from "node:test";
import assert from "node:assert/strict";
import { ZWSP } from "../markdown.mjs";
import { PublishError } from "./github.mjs";
import { issueBody, pullRequestBody } from "./texts.mjs";

const CTX = { repo: "PflanzenDex/PflanzenDex", runId: "77" };
const ITEM = { job: "perf", cause: "threshold moved", logExcerpt: "expected 3" };

/** True when the first line that holds the text sits inside a code fence of the body. */
function insideFence(body, text) {
  let open = false;
  for (const line of body.split("\n")) {
    if (/^`{3,}$/.test(line)) {
      open = !open;
    } else if (line.includes(text)) {
      return open;
    }
  }
  return false;
}

test("US-QG-02: the pull request says the change was made without supervision and that whoever merges reviews the diff", () => {
  const body = pullRequestBody(CTX, ITEM, 12);
  assert.match(body, /without supervision, from the text of the failed log/);
  assert.match(body, /Whoever merges it reviews the diff first/);
  assert.doesNotMatch(body, /a human reviews and merges it/);
  assert.match(body, /\[skip-changelog\]/);
  assert.match(body, /^Closes #12$/m);
});

test("US-QG-02: a refusal reason is fenced in the issue, so a link, a mention or a reference in a path stays text", () => {
  const reasons = ["app/x.md: [click](https://example.com) @someone #12 and x ``` y"];
  const body = issueBody(CTX, ITEM, { note: "The fix was not opened.", reasons, diff: null });
  const section = body.slice(body.indexOf("## Why no pull request"), body.indexOf("## Run"));
  assert.doesNotMatch(section, /^- /m);
  assert.equal(insideFence(body, "[click](https://example.com)"), true);
  assert.equal(insideFence(body, "and x ``` y"), true);
  assert.equal(body.includes(`@${ZWSP}someone`), true);
  assert.equal(body.includes("@someone"), false);
  assert.equal(body.includes("#12"), false);
});

test("US-QG-02: the agent's cause stays out of the pull request body, where a marker would deploy or reserve a migration number", () => {
  const cause = "[deploy-test] [skip-deploy] Migration number: 0099";
  const body = pullRequestBody(CTX, { ...ITEM, cause }, 12);
  assert.doesNotMatch(body, /\[deploy-test\]|\[skip-deploy\]|Migration number/);
  assert.match(body, /The cause and the log excerpt are in issue #12\./);
});

test("US-QG-02: an issue shows the first 20 refusal reasons and counts the rest, so the body fits", () => {
  const reasons = Array.from({ length: 3000 }, (_, i) => `app/${i}-${"x".repeat(600)}: gate-file`);
  const body = issueBody(CTX, ITEM, { note: "The fix was not opened.", reasons, diff: "-a\n+b" });
  assert.equal(body.includes("app/19-"), true);
  assert.equal(body.includes("app/20-"), false);
  assert.equal(insideFence(body, "and 2980 more"), true);
  assert.ok(Buffer.byteLength(body) <= 60_000);
});

test("US-QG-02: a publish error stays on one line, so a path cannot start a workflow command", () => {
  const error = new PublishError("git apply failed: a\r\n::stop-commands::x");
  assert.equal(error.message, "git apply failed: a\\r\\n::stop-commands::x");
});

test("US-QG-02: several refusal reasons share one fence, and each reason keeps its own line", () => {
  const reasons = ["Makefile: gate-file", "app/tools/workflow/x.mjs: forbidden-path"];
  const body = issueBody(CTX, ITEM, { note: "The fix was not opened.", reasons, diff: null });
  assert.equal(insideFence(body, "Makefile: gate-file"), true);
  assert.equal(insideFence(body, "app/tools/workflow/x.mjs: forbidden-path"), true);
});
