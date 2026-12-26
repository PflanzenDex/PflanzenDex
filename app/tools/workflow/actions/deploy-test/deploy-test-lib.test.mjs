// TE-23 (#3219): the rules of the automatic test deploy, as pure functions
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkChangelog } from "../../../check/delivery/release/check-changelog.mjs";
import {
  addsNewsLine,
  commentMarker,
  commentText,
  decide,
  issueNumbers,
  landedPr,
  orderVerdict,
  reportedCommits,
  SKIP_DEPLOY_MARKER,
  stripHtmlComments,
  toChange,
} from "./deploy-test-lib.mjs";

const FRAGMENT = "app/packages/web/src/news/unreleased/3219-automatic-test-deploy.json";
const WITH_TITLE = JSON.stringify({
  title: "Test",
  line: "Ein Satz.",
  area: "Heute",
  kind: "feature",
});
const WITHOUT_TITLE = JSON.stringify({ line: "Ein Satz.", area: "Heute", kind: "feature" });
const reader = (files) => (path) => files[path];
const added = [{ status: "A", path: FRAGMENT }];

test("TE-23 (#3219) AC 1: a feat that adds a news fragment with a title deploys", () => {
  const result = decide({
    title: "feat(te): the test environment deploys by itself (#3219)",
    changes: added,
    readFile: reader({ [FRAGMENT]: WITH_TITLE }),
  });
  assert.equal(result.deploy, true);
  assert.match(result.reason, /news fragment with a title/);
});

test("TE-23 (#3219) AC 1: a fix that adds a news fragment with a title deploys", () => {
  const result = decide({
    title: "fix(te): the deploy waits for the lock",
    changes: added,
    readFile: reader({ [FRAGMENT]: WITH_TITLE }),
  });
  assert.equal(result.deploy, true);
});

test("TE-23 (#3219) AC 2: a feat without a news fragment does not deploy, and the reason says so", () => {
  const result = decide({ title: "feat(te): something", changes: [], readFile: reader({}) });
  assert.equal(result.deploy, false);
  assert.match(result.reason, /adds no news fragment with a title/);
});

test("TE-23 (#3219) AC 2: a news fragment without a title does not count", () => {
  const result = decide({
    title: "feat(te): something",
    changes: added,
    readFile: reader({ [FRAGMENT]: WITHOUT_TITLE }),
  });
  assert.equal(result.deploy, false);
});

test("TE-23 (#3219) AC 2: a fragment that is only changed, or sits outside the folder, does not count", () => {
  const changed = [{ status: "M", path: FRAGMENT }];
  const elsewhere = [{ status: "A", path: "docs/3219-automatic-test-deploy.json" }];
  assert.equal(
    decide({ title: "fix(te): x", changes: changed, readFile: reader({ [FRAGMENT]: WITH_TITLE }) })
      .deploy,
    false,
  );
  assert.equal(
    decide({ title: "fix(te): x", changes: elsewhere, readFile: reader({ docs: WITH_TITLE }) })
      .deploy,
    false,
  );
});

test("TE-23 (#3219) AC 2: a renamed fragment counts as added, as the changelog gate counts it", () => {
  const renamed = [{ status: "A", path: FRAGMENT }];
  assert.equal(
    decide({ title: "fix(te): x", changes: renamed, readFile: reader({ [FRAGMENT]: WITH_TITLE }) })
      .deploy,
    true,
  );
});

test("TE-23 (#3219) AC 2: [skip-deploy] turns the deploy off, in the title or the description, in any case", () => {
  const withNews = { changes: added, readFile: reader({ [FRAGMENT]: WITH_TITLE }) };
  assert.equal(decide({ title: "feat(te): x [Skip-Deploy]", ...withNews }).deploy, false);
  assert.equal(
    decide({ title: "feat(te): x", body: "Notes: [skip-deploy]", ...withNews }).deploy,
    false,
  );
});

test("TE-23 (#3219) AC 2: [skip-deploy] wins over [deploy-test]", () => {
  const result = decide({
    title: "chore(te): x",
    body: "[deploy-test] and [skip-deploy]",
    changes: [],
    readFile: reader({}),
  });
  assert.equal(result.deploy, false);
  assert.match(result.reason, /skip-deploy/);
});

test("TE-23 (#3219) AC 1: [deploy-test] deploys without a news fragment, whatever the type", () => {
  const result = decide({
    title: "chore(dev): tidy the tools",
    body: "[deploy-test]",
    changes: [],
    readFile: reader({}),
  });
  assert.equal(result.deploy, true);
});

test("TE-23 (#3219) AC 2: a title without a type says it is unknown and does not deploy", () => {
  const result = decide({
    title: "Merge branch dev",
    changes: added,
    readFile: reader({ [FRAGMENT]: WITH_TITLE }),
  });
  assert.equal(result.deploy, false);
  assert.match(result.reason, /"unknown"/);
});

test("TE-23 (#3219) AC 2: the decision follows checkChangelog for feat and fix without a marker", () => {
  const cases = [
    { title: "feat(te): a", changes: added, files: { [FRAGMENT]: WITH_TITLE } },
    { title: "fix(te): b", changes: added, files: { [FRAGMENT]: WITHOUT_TITLE } },
    { title: "feat(te): c", changes: [], files: {} },
    {
      title: "fix(te): d",
      changes: [{ status: "M", path: FRAGMENT }],
      files: { [FRAGMENT]: WITH_TITLE },
    },
    {
      title: "feat(te): e",
      changes: [{ status: "A", path: "docs/x.json" }],
      files: { "docs/x.json": WITH_TITLE },
    },
  ];
  for (const { title, changes, files } of cases) {
    const readFile = reader(files);
    const gate = checkChangelog({ title, body: "", changes, readFile });
    assert.equal(decide({ title, changes, readFile }).deploy, gate.ok, `parity for "${title}"`);
  }
});

test("TE-23 (#3219) AC 1: addsNewsLine reads only the fragments the pull request adds", () => {
  assert.equal(addsNewsLine(added, reader({ [FRAGMENT]: WITH_TITLE })), true);
  assert.equal(addsNewsLine([{ status: "D", path: FRAGMENT }], reader({})), false);
});

test("TE-23 (#3219) AC 1: a file of the pull request maps to the changelog shape (added, removed, changed)", () => {
  assert.deepEqual(toChange({ filename: "a", status: "added" }), { status: "A", path: "a" });
  assert.deepEqual(toChange({ filename: "b", status: "renamed" }), { status: "A", path: "b" });
  assert.deepEqual(toChange({ filename: "c", status: "removed" }), { status: "D", path: "c" });
  assert.deepEqual(toChange({ filename: "d", status: "modified" }), { status: "M", path: "d" });
});

test("TE-23 (#3219) AC 1: a commit is landed by a pull request only when that pull merged into dev with this merge commit", () => {
  const sha = "abc123";
  const pr = {
    number: 7,
    merged_at: "2026-12-25T10:00:00Z",
    base: { ref: "dev" },
    merge_commit_sha: sha,
  };
  assert.equal(landedPr([pr], sha), pr);
  assert.equal(landedPr([{ ...pr, merged_at: null }], sha), null);
  assert.equal(landedPr([{ ...pr, base: { ref: "main" } }], sha), null);
  assert.equal(landedPr([{ ...pr, merge_commit_sha: "other" }], sha), null);
});

test("TE-23 (#3219) AC 6: issue numbers come from closing and partial keywords, once each, sorted", () => {
  assert.deepEqual(issueNumbers("Closes #12, refs #13 and fixes #12"), [12, 13]);
  assert.deepEqual(issueNumbers("Resolves: #9\nFixed #4"), [4, 9]);
  assert.deepEqual(issueNumbers("See #77 for background"), []);
  assert.deepEqual(issueNumbers(""), []);
});

test("TE-23 (#3219) AC 6: the reported commits are those dev has after the last deploy and main does not, plus the deployed one", () => {
  assert.deepEqual(
    reportedCommits({ deployed: "d", since: ["m1", "c1", "d"], notInMain: ["c1", "d"] }),
    ["d", "c1"],
  );
  assert.deepEqual(reportedCommits({ deployed: "d", since: [], notInMain: [] }), ["d"]);
});

test("TE-23 (#3219) AC 6: the comment names the date, the time in UTC, the version and the commit, with the marker", () => {
  const text = commentText({
    now: new Date("2026-12-25T14:03:59Z"),
    version: "0.4.0",
    sha: "0123456789abcdef",
  });
  assert.match(text, /on 2026-12-25 at 14:03 UTC, version 0\.4\.0 \(commit 0123456\)\./);
  assert.ok(text.includes(commentMarker("0123456789abcdef")));
});

test("TE-23 (#3219) FR-QG-14: a verdict with no record backs up first and skips nothing", () => {
  const verdict = orderVerdict({
    recorded: "",
    sha: "s",
    automatic: true,
    compare: null,
    recordedOnDev: false,
  });
  assert.equal(verdict.skip, false);
  assert.equal(verdict.migrate, true);
});

test("TE-23 (#3219) FR-QG-14: an automatic run older than a recorded commit on dev is skipped, and backs nothing up", () => {
  const verdict = orderVerdict({
    recorded: "r",
    sha: "s",
    automatic: true,
    compare: { status: "behind", files: [] },
    recordedOnDev: true,
  });
  assert.equal(verdict.skip, true);
  assert.equal(verdict.migrate, false);
});

test("TE-23 (#3219) AC 7: a branch deployed by hand is replaced by a marked merge, so an older dev commit is not skipped", () => {
  const verdict = orderVerdict({
    recorded: "branch",
    sha: "s",
    automatic: true,
    compare: { status: "behind", files: [] },
    recordedOnDev: false,
  });
  assert.equal(verdict.skip, false);
});

test("TE-23 (#3219) FR-QG-14: a run by hand may go back to an older commit", () => {
  const verdict = orderVerdict({
    recorded: "r",
    sha: "s",
    automatic: false,
    compare: { status: "behind", files: [] },
    recordedOnDev: true,
  });
  assert.equal(verdict.skip, false);
});

test("TE-23 (#3219) AC 4: a change under the migrations folder asks for a backup first", () => {
  const verdict = orderVerdict({
    recorded: "r",
    sha: "s",
    automatic: true,
    compare: { status: "ahead", files: [{ filename: "app/packages/db/migrations/0036_new.sql" }] },
    recordedOnDev: true,
  });
  assert.equal(verdict.migrate, true);
  assert.equal(verdict.skip, false);
});

test("TE-23 (#3219) AC 4: a change outside the migrations folder needs no backup", () => {
  const verdict = orderVerdict({
    recorded: "r",
    sha: "s",
    automatic: true,
    compare: { status: "ahead", files: [{ filename: "app/packages/web/src/x.ts" }] },
    recordedOnDev: true,
  });
  assert.equal(verdict.migrate, false);
});

test("TE-23 (#3219) AC 4: the verdict reasons do not promise a backup, so a prod deploy is not told it gets one", () => {
  const noRecord = orderVerdict({
    recorded: "",
    sha: "s",
    automatic: false,
    compare: { status: "ahead", files: [] },
    recordedOnDev: false,
  });
  const migration = orderVerdict({
    recorded: "r",
    sha: "s",
    automatic: true,
    compare: { status: "ahead", files: [{ filename: "app/packages/db/migrations/0036_new.sql" }] },
    recordedOnDev: true,
  });
  const plain = orderVerdict({
    recorded: "r",
    sha: "s",
    automatic: true,
    compare: { status: "ahead", files: [{ filename: "app/packages/web/src/x.ts" }] },
    recordedOnDev: true,
  });
  assert.equal(noRecord.migrate, true);
  assert.equal(migration.migrate, true);
  for (const reason of [noRecord.reason, migration.reason, plain.reason])
    assert.doesNotMatch(reason, /backup|backed up/);
});

test("TE-23 (#3219) AC 4: a compare list at its file limit asks for a backup, the conservative side", () => {
  const files = Array.from({ length: 300 }, (_, i) => ({ filename: `app/x${i}.ts` }));
  assert.equal(
    orderVerdict({
      recorded: "r",
      sha: "s",
      automatic: false,
      compare: { status: "ahead", files },
      recordedOnDev: false,
    }).migrate,
    true,
  );
});

const migrateOf = (path) =>
  orderVerdict({
    recorded: "r",
    sha: "s",
    automatic: false,
    compare: { status: "ahead", files: [{ filename: path }] },
    recordedOnDev: true,
  }).migrate;

test("TE-23 (#3219) AC 4: a Keycloak or db-init change asks for a backup, as a migration does (the sign-in database changes too)", () => {
  assert.equal(migrateOf("app/config/deploy/docker/keycloak/Dockerfile"), true);
  assert.equal(migrateOf("app/config/deploy/docker/db-init/01-keycloak.sql"), true);
  assert.equal(migrateOf("app/config/deploy/scripts/backup.sh"), false);
});

test("TE-23 (#3219) AC 2: HTML comments are not read as markers or issue references", () => {
  assert.equal(stripHtmlComments("a <!-- [skip-deploy]\nClose #1 --> b"), "a  b");
  assert.equal(stripHtmlComments("a <!<!-- x -->-- [deploy-test] --> b"), "a  b");
  assert.equal(stripHtmlComments("[deploy-test] visible"), "[deploy-test] visible");
  assert.deepEqual(issueNumbers("<!-- Closes #5 -->\nRefs #6"), [6]);
  assert.equal(
    decide({
      title: "feat(te): x",
      body: "<!-- [skip-deploy] -->",
      changes: added,
      readFile: reader({ [FRAGMENT]: WITH_TITLE }),
    }).deploy,
    true,
  );
});

test("TE-23 (#3219) AC 2: the real pull request template does not trigger a marker from its hidden comments", () => {
  const template = readFileSync(
    new URL("../../../../../.github/pull_request_template.md", import.meta.url),
    "utf8",
  );
  // The template names the markers in a hidden comment: the test is only meaningful when the comment is there.
  assert.ok(
    template.includes(SKIP_DEPLOY_MARKER),
    "the template names the skip marker in a comment",
  );
  const result = decide({
    title: "feat(te): x",
    body: template,
    changes: added,
    readFile: reader({ [FRAGMENT]: WITH_TITLE }),
  });
  assert.equal(result.deploy, true, result.reason);
  assert.equal(result.reason.includes(SKIP_DEPLOY_MARKER), false);
});
