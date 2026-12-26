// TE-23 (#3219): the three CLIs of the automatic test deploy, run against a fake GitHub client (no network)
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as decideMain } from "./decide.mjs";
import { main as orderMain } from "./order.mjs";
import { commentDeploy, main as commentMain } from "./comment.mjs";

const REPO = "PflanzenDex/PflanzenDex";
const FRAGMENT = "app/packages/web/src/news/unreleased/3219-automatic-test-deploy.json";
const WITH_TITLE = JSON.stringify({
  title: "Test",
  line: "Ein Satz.",
  area: "Heute",
  kind: "feature",
});

/**
 * A fake of the gh client: `routes` maps an API path (without query) to its JSON value, or to a function of the page number.
 * Lists answer page 1 and an empty page after it. Writes (POST) are recorded in `posts`.
 */
function fakeClient(routes) {
  const posts = [];
  const client = {
    posts,
    run(cmd, args) {
      if (cmd !== "gh") throw new Error(`unexpected command ${cmd}`);
      const path = args.find((a) => a.startsWith("repos/"));
      if (args.includes("POST")) {
        posts.push({ path, body: args.at(-1).replace(/^body=/, "") });
        return "{}";
      }
      const [base, query = ""] = path.split("?");
      if (!(base in routes)) throw new Error(`no route for ${base}`);
      const page = Number(new URLSearchParams(query).get("page") ?? 1);
      const value = typeof routes[base] === "function" ? routes[base](page) : routes[base];
      return JSON.stringify(Array.isArray(value) && page > 1 ? [] : value);
    },
  };
  return client;
}

const tempOutputs = () => {
  const dir = mkdtempSync(join(tmpdir(), "deploy-test-"));
  return { GITHUB_OUTPUT: join(dir, "out"), GITHUB_STEP_SUMMARY: join(dir, "summary") };
};

const pr = (number, extra = {}) => ({
  number,
  title: "feat(te): the test environment deploys by itself (#3219)",
  body: "Closes #3219",
  merged_at: "2026-12-25T10:00:00Z",
  base: { ref: "dev" },
  merge_commit_sha: "sha-new",
  ...extra,
});

test("TE-23 (#3219) AC 1: decide writes deploy=yes for a merged feat with a news fragment", async () => {
  const client = fakeClient({
    [`repos/${REPO}/commits/sha-new/pulls`]: [pr(3300)],
    [`repos/${REPO}/pulls/3300/files`]: [
      { filename: FRAGMENT, status: "added" },
      { filename: "app/x.ts", status: "modified" },
    ],
    [`repos/${REPO}/contents/${FRAGMENT}`]: { content: Buffer.from(WITH_TITLE).toString("base64") },
  });
  const env = { GITHUB_REPOSITORY: REPO, GITHUB_SHA: "sha-new", ...tempOutputs() };
  assert.equal(await decideMain(env, client), 0);
  assert.match(readFileSync(env.GITHUB_OUTPUT, "utf8"), /^deploy=yes$/m);
  assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, "utf8"), /Pull request: #3300/);
});

test("TE-23 (#3219) AC 2: decide writes deploy=no and says why when no pull request lands the commit", async () => {
  const client = fakeClient({ [`repos/${REPO}/commits/sha-new/pulls`]: [] });
  const env = { GITHUB_REPOSITORY: REPO, GITHUB_SHA: "sha-new", ...tempOutputs() };
  await decideMain(env, client);
  const output = readFileSync(env.GITHUB_OUTPUT, "utf8");
  assert.match(output, /^deploy=no$/m);
  assert.match(output, /no merged pull request into dev/);
});

test("TE-23 (#3219) AC 2: decide writes deploy=no for a [skip-deploy] pull request, even with a news fragment", async () => {
  const client = fakeClient({
    [`repos/${REPO}/commits/sha-new/pulls`]: [pr(3301, { body: "Closes #3219\n[skip-deploy]" })],
    [`repos/${REPO}/pulls/3301/files`]: [{ filename: FRAGMENT, status: "added" }],
    [`repos/${REPO}/contents/${FRAGMENT}`]: { content: Buffer.from(WITH_TITLE).toString("base64") },
  });
  const env = { GITHUB_REPOSITORY: REPO, GITHUB_SHA: "sha-new", ...tempOutputs() };
  await decideMain(env, client);
  assert.match(readFileSync(env.GITHUB_OUTPUT, "utf8"), /^deploy=no$/m);
});

test("TE-23 (#3219) FR-QG-14: order skips an automatic run whose commit is older than a recorded commit on dev", async () => {
  const client = fakeClient({
    [`repos/${REPO}/compare/rec...sha-old`]: { status: "behind", files: [] },
    [`repos/${REPO}/compare/dev...rec`]: { status: "behind", files: [] },
  });
  const env = {
    GITHUB_REPOSITORY: REPO,
    TARGET_SHA: "sha-old",
    RECORDED_SHA: "rec",
    AUTOMATIC: "yes",
    ...tempOutputs(),
  };
  assert.equal(await orderMain(env, client), 0);
  const output = readFileSync(env.GITHUB_OUTPUT, "utf8");
  assert.match(output, /^skip=yes$/m);
  assert.match(output, /^migrate=no$/m);
});

test("TE-23 (#3219) FR-QG-14: a queued older run skips after a newer deploy, and the run summary says so", async () => {
  // Two automatic runs on dev: the newer commit deploys first and is recorded; the older run that waits behind it reads the record.
  const client = fakeClient({
    [`repos/${REPO}/compare/sha-old...sha-new`]: { status: "ahead", files: [] },
    [`repos/${REPO}/compare/sha-new...sha-old`]: { status: "behind", files: [] },
    [`repos/${REPO}/compare/dev...sha-new`]: { status: "behind", files: [] },
  });
  const newer = {
    GITHUB_REPOSITORY: REPO,
    TARGET_SHA: "sha-new",
    RECORDED_SHA: "sha-old",
    AUTOMATIC: "yes",
    ...tempOutputs(),
  };
  assert.equal(await orderMain(newer, client), 0);
  assert.match(readFileSync(newer.GITHUB_OUTPUT, "utf8"), /^skip=no$/m, "the newer commit deploys");

  const older = {
    GITHUB_REPOSITORY: REPO,
    TARGET_SHA: "sha-old",
    RECORDED_SHA: "sha-new",
    AUTOMATIC: "yes",
    ...tempOutputs(),
  };
  assert.equal(await orderMain(older, client), 0);
  assert.match(
    readFileSync(older.GITHUB_OUTPUT, "utf8"),
    /^skip=yes$/m,
    "the older commit is skipped",
  );
  const summary = readFileSync(older.GITHUB_STEP_SUMMARY, "utf8");
  assert.match(summary, /Skip \(older than the deployed commit\): \*\*yes\*\*/);
  assert.match(summary, /Reason: /);
});

test("TE-23 (#3219) AC 7: order does not skip a commit when the recorded commit is a branch deployed by hand", async () => {
  const client = fakeClient({
    [`repos/${REPO}/compare/branch...sha-old`]: { status: "behind", files: [] },
    [`repos/${REPO}/compare/dev...branch`]: { status: "ahead", files: [] },
  });
  const env = {
    GITHUB_REPOSITORY: REPO,
    TARGET_SHA: "sha-old",
    RECORDED_SHA: "branch",
    AUTOMATIC: "yes",
    ...tempOutputs(),
  };
  await orderMain(env, client);
  assert.match(readFileSync(env.GITHUB_OUTPUT, "utf8"), /^skip=no$/m);
});

test("TE-23 (#3219) AC 4: order asks for a backup when nothing is recorded, and a run by hand never skips", async () => {
  const none = fakeClient({});
  const first = {
    GITHUB_REPOSITORY: REPO,
    TARGET_SHA: "sha-new",
    RECORDED_SHA: "",
    AUTOMATIC: "no",
    ...tempOutputs(),
  };
  await orderMain(first, none);
  const firstOutput = readFileSync(first.GITHUB_OUTPUT, "utf8");
  assert.match(firstOutput, /^migrate=yes$/m);
  assert.match(firstOutput, /^skip=no$/m);

  const byHand = fakeClient({
    [`repos/${REPO}/compare/rec...sha-old`]: { status: "behind", files: [] },
  });
  const second = {
    GITHUB_REPOSITORY: REPO,
    TARGET_SHA: "sha-old",
    RECORDED_SHA: "rec",
    AUTOMATIC: "no",
    ...tempOutputs(),
  };
  await orderMain(second, byHand);
  assert.match(readFileSync(second.GITHUB_OUTPUT, "utf8"), /^skip=no$/m);
});

test("TE-23 (#3219) AC 6: comment posts once per issue of the new pull requests, with the date, time and version", async () => {
  const client = fakeClient({
    [`repos/${REPO}/compare/prev...dep`]: {
      total_commits: 2,
      commits: [{ sha: "c1" }, { sha: "dep" }],
    },
    [`repos/${REPO}/compare/main...dep`]: {
      total_commits: 2,
      commits: [{ sha: "c1" }, { sha: "dep" }],
    },
    [`repos/${REPO}/commits/c1/pulls`]: [
      pr(3301, { body: "Closes #3290", merge_commit_sha: "c1" }),
    ],
    [`repos/${REPO}/commits/dep/pulls`]: [
      pr(3302, { body: "Refs #3291 and fixes #3290", merge_commit_sha: "dep" }),
    ],
    [`repos/${REPO}/issues/3290/comments`]: [],
    [`repos/${REPO}/issues/3291/comments`]: [],
  });
  const result = await commentDeploy(client, {
    repo: REPO,
    deployed: "dep",
    previous: "prev",
    version: "0.4.0",
    now: new Date("2026-12-25T14:03:00Z"),
  });
  assert.deepEqual(result.posted, [3290, 3291]);
  assert.equal(client.posts.length, 2);
  assert.match(client.posts[0].body, /on 2026-12-25 at 14:03 UTC, version 0\.4\.0 \(commit dep\)/);
});

test("TE-23 (#3219) AC 6: a rerun of the same deploy posts nothing new for an issue that already has the marker", async () => {
  const client = fakeClient({
    [`repos/${REPO}/compare/prev...dep`]: { total_commits: 1, commits: [{ sha: "dep" }] },
    [`repos/${REPO}/compare/main...dep`]: { total_commits: 1, commits: [{ sha: "dep" }] },
    [`repos/${REPO}/commits/dep/pulls`]: [
      pr(3302, { body: "Closes #3290", merge_commit_sha: "dep" }),
    ],
    [`repos/${REPO}/issues/3290/comments`]: [
      { body: "Deployed ... <!-- pflanzendex-deploy-test: dep -->" },
    ],
  });
  const result = await commentDeploy(client, {
    repo: REPO,
    deployed: "dep",
    previous: "prev",
    version: "0.4.0",
    now: new Date(),
  });
  assert.deepEqual(result.already, [3290]);
  assert.deepEqual(result.posted, []);
  assert.equal(client.posts.length, 0);
});

test("TE-23 (#3219) AC 6: without a previous deploy the comment covers the deployed commit's pull request only", async () => {
  const client = fakeClient({
    [`repos/${REPO}/commits/dep/pulls`]: [
      pr(3302, { body: "Closes #3290", merge_commit_sha: "dep" }),
    ],
    [`repos/${REPO}/issues/3290/comments`]: [],
  });
  const result = await commentDeploy(client, {
    repo: REPO,
    deployed: "dep",
    previous: "",
    version: "0.4.0",
    now: new Date(),
  });
  assert.equal(result.commits, 1);
  assert.deepEqual(result.posted, [3290]);
});

test("TE-23 (#3219) AC 6: a failed issue is named and makes the comment step red, the others still get their comment", async () => {
  const client = fakeClient({
    [`repos/${REPO}/commits/dep/pulls`]: [
      pr(3302, { body: "Closes #3290\nCloses #3291", merge_commit_sha: "dep" }),
    ],
    [`repos/${REPO}/issues/3290/comments`]: () => {
      throw new Error("HTTP 404");
    },
    [`repos/${REPO}/issues/3291/comments`]: [],
  });
  const env = {
    GITHUB_REPOSITORY: REPO,
    DEPLOYED_SHA: "dep",
    PREVIOUS_SHA: "",
    APP_VERSION: "0.4.0",
    ...tempOutputs(),
  };
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal(await commentMain(env, client, new Date("2026-12-25T14:03:00Z")), 1);
  } finally {
    console.error = originalError;
  }
  const summary = readFileSync(env.GITHUB_STEP_SUMMARY, "utf8");
  assert.match(summary, /#3290 \(HTTP 404\)/);
  assert.match(summary, /Commented: #3291/);
  assert.equal(client.posts.length, 1);
});

test("TE-23 (#3219) AC 6: a commit list cut by the compare API is said in the summary, not hidden", async () => {
  const client = fakeClient({
    [`repos/${REPO}/compare/prev...dep`]: { total_commits: 300, commits: [{ sha: "dep" }] },
    [`repos/${REPO}/compare/main...dep`]: { total_commits: 1, commits: [{ sha: "dep" }] },
    [`repos/${REPO}/commits/dep/pulls`]: [],
  });
  const result = await commentDeploy(client, {
    repo: REPO,
    deployed: "dep",
    previous: "prev",
    version: "0.4.0",
    now: new Date(),
  });
  assert.equal(result.truncated, true);
});

/** Commit shas c0 … c(total-1), and the compare route of a list of `total` commits, served 100 per page as the compare API pages it. */
function comparePages(total) {
  const shas = Array.from({ length: total }, (_, i) => `c${i}`);
  const page = (p) => ({
    total_commits: total,
    commits: shas.slice((p - 1) * 100, p * 100).map((sha) => ({ sha })),
  });
  return { shas, page };
}

/** Routes of the pull requests of each commit: none of them names an issue. */
const noPulls = (shas) =>
  Object.fromEntries(shas.map((sha) => [`repos/${REPO}/commits/${sha}/pulls`, []]));

test("TE-23 (#3219) AC 6: the compare lists are read page by page, so a commit past the first 100 still names its issue", async () => {
  const { shas, page } = comparePages(150);
  const client = fakeClient({
    [`repos/${REPO}/compare/prev...dep`]: page,
    [`repos/${REPO}/compare/main...dep`]: page,
    ...noPulls([...shas, "dep"]),
    [`repos/${REPO}/commits/c120/pulls`]: [
      pr(3302, { body: "Closes #3290", merge_commit_sha: "c120" }),
    ],
    [`repos/${REPO}/issues/3290/comments`]: [],
  });
  const result = await commentDeploy(client, {
    repo: REPO,
    deployed: "dep",
    previous: "prev",
    version: "0.4.0",
    now: new Date("2026-12-25T14:03:00Z"),
  });
  assert.equal(result.commits, 151);
  assert.equal(result.truncated, false);
  assert.deepEqual(result.posted, [3290]);
});

test("TE-23 (#3219) AC 6: a compare list longer than the page limit is read up to the limit and said as cut", async () => {
  const { shas, page } = comparePages(1000);
  const client = fakeClient({
    [`repos/${REPO}/compare/prev...dep`]: page,
    [`repos/${REPO}/compare/main...dep`]: page,
    ...noPulls([...shas, "dep"]),
  });
  const result = await commentDeploy(client, {
    repo: REPO,
    deployed: "dep",
    previous: "prev",
    version: "0.4.0",
    now: new Date(),
  });
  assert.equal(result.commits, 501);
  assert.equal(result.truncated, true);
});

test("TE-23 (#3219) AC 6: a deploy that names more than 20 issues comments the first 20 and says which are left out", async () => {
  const numbers = Array.from({ length: 22 }, (_, i) => i + 1);
  const routes = {
    [`repos/${REPO}/commits/dep/pulls`]: [
      pr(5, { body: numbers.map((n) => `Refs #${n}`).join("\n") }),
    ],
  };
  for (const n of numbers) routes[`repos/${REPO}/issues/${n}/comments`] = [];
  const client = fakeClient(routes);
  const summary = tempOutputs();
  const code = await commentMain(
    {
      GITHUB_REPOSITORY: REPO,
      DEPLOYED_SHA: "dep",
      APP_VERSION: "0.4.0",
      ...summary,
    },
    client,
    new Date("2026-12-26T08:00:00Z"),
  );
  assert.equal(code, 0, "the cap is a visible note, not a failed run");
  assert.equal(client.posts.length, 20);
  assert.equal(
    client.posts.some((p) => p.path.endsWith("/issues/21/comments")),
    false,
  );
  const text = readFileSync(summary.GITHUB_STEP_SUMMARY, "utf8");
  assert.match(
    text,
    /Left out \(limit 20 comments per deploy; no comment for these issues\): #21, #22/,
  );
});

test("TE-23 (#3219) AC 4: the order summary names the backup for the test environment, and leaves a prod backup to the release checklist", async () => {
  const base = {
    GITHUB_REPOSITORY: REPO,
    TARGET_SHA: "sha-new",
    RECORDED_SHA: "",
    AUTOMATIC: "no",
  };
  const testOut = tempOutputs();
  assert.equal(await orderMain({ ...base, ENVIRONMENT: "test", ...testOut }, fakeClient({})), 0);
  const testText = readFileSync(testOut.GITHUB_STEP_SUMMARY, "utf8");
  assert.match(testText, /Migration in this deploy: \*\*yes\*\*/);
  assert.match(testText, /the test environment is backed up first \(this run\)/);

  const prodOut = tempOutputs();
  assert.equal(await orderMain({ ...base, ENVIRONMENT: "prod", ...prodOut }, fakeClient({})), 0);
  const prodText = readFileSync(prodOut.GITHUB_STEP_SUMMARY, "utf8");
  assert.match(
    prodText,
    /take the backup by the release checklist first \(this run backs up the test environment only\)/,
  );
  assert.equal(prodText.includes("is backed up first (this run)"), false);
});

test("TE-23 (#3219) AC 1: the CLIs refuse to run without their inputs", async () => {
  await assert.rejects(decideMain({}, fakeClient({})), /GITHUB_REPOSITORY is not set/);
  await assert.rejects(
    commentMain({ GITHUB_REPOSITORY: REPO, DEPLOYED_SHA: "d" }, fakeClient({}), new Date()),
    /APP_VERSION is not set/,
  );
});
