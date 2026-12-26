// TE-23 (#3219): the rules of the automatic test deploy (E-14 and FR-QG-14 for the test environment). Pure functions, no I/O: the
// CLIs decide.mjs, order.mjs and comment.mjs read GitHub and the host and pass the data here. The news-line rule reuses the helpers
// of check-changelog.mjs, so a parity test keeps the two in step.
import { fragmentEntry } from "../../../../packages/web/src/app/destinations/account-area/whats-new/news-lines.mjs";
import { commitType, isFragmentPath } from "../../../check/delivery/release/check-changelog.mjs";

export const DEPLOY_MARKER = "[deploy-test]";
export const SKIP_DEPLOY_MARKER = "[skip-deploy]";
export const MIGRATIONS_DIR = "app/packages/db/migrations/";
/**
 * The inputs of the database state a deploy can change: the migrations, and the Keycloak image and its database setup (a Keycloak
 * version change migrates the sign-in database, so it gets the same backup, TE-23 AC 4).
 */
export const MIGRATION_INPUTS = [
  MIGRATIONS_DIR,
  "app/config/deploy/docker/keycloak/",
  "app/config/deploy/docker/db-init/",
];
/** The compare API lists at most this many files; a list at the limit counts as a migration (the conservative side). */
export const COMPARE_FILE_LIMIT = 300;
/** The compare API lists at most this many commits. */
export const COMPARE_COMMIT_LIMIT = 250;

export const commentMarker = (sha) => `<!-- pflanzendex-deploy-test: ${sha} -->`;

const mentions = (text, marker) => text.toLowerCase().includes(marker);

/**
 * The text a pull request shows without its hidden HTML comments. The template's comments name the markers and the issue keywords
 * (TE-23): a marker or a reference inside a comment is not an instruction, so it is removed before the rules read the text.
 */
export function stripHtmlComments(text = "") {
  // Until nothing changes: a removal can join the two halves around it to a new comment (CodeQL, incomplete sanitization).
  let shown = text;
  let before;
  do {
    before = shown;
    shown = before.replace(/<!--[\s\S]*?-->/g, "");
  } while (shown !== before);
  return shown;
}

/** A file of the pull request in the shape of check-changelog.mjs: added (renamed counts as added), removed (D) or changed (M). */
export const toChange = (file) => ({
  status:
    file.status === "added" || file.status === "renamed"
      ? "A"
      : file.status === "removed"
        ? "D"
        : "M",
  path: file.filename,
});

/** The paths whose text the decision reads: the fragments the pull request adds, selected as checkChangelog selects them. */
export const fragmentPathsToRead = (changes) =>
  changes.filter((c) => c.status === "A" && isFragmentPath(c.path)).map((c) => c.path);

/** True when a fragment the pull request adds has a title: the "adds the line" rule of checkChangelog. */
export const addsNewsLine = (changes, readFile) =>
  fragmentPathsToRead(changes).some((path) => fragmentEntry(readFile(path))?.title !== undefined);

/** The merged pull request into dev that the squash merge `sha` of dev is, or null (make merge squashes into dev). */
export const landedPr = (pulls, sha) =>
  pulls.find((p) => p.merged_at && p.base?.ref === "dev" && p.merge_commit_sha === sha) ?? null;

/** The merged pulls into dev among the pulls of one commit (a commit of dev can name more than one). */
export const mergedIntoDev = (pulls) => pulls.filter((p) => p.merged_at && p.base?.ref === "dev");

/**
 * The decision of one merge: deploy the test environment, or not, with the reason the run shows (AC 1, AC 2, AC 7 of TE-23).
 * `[skip-deploy]` wins over `[deploy-test]`; a feat or fix that adds a news line deploys; everything else does not.
 * @returns {{deploy: boolean, reason: string}}
 */
export function decide({ title, body = "", changes, readFile }) {
  const text = stripHtmlComments(`${title}\n${body}`);
  if (mentions(text, SKIP_DEPLOY_MARKER))
    return { deploy: false, reason: `${SKIP_DEPLOY_MARKER} is in the title or the description` };
  if (mentions(text, DEPLOY_MARKER))
    return { deploy: true, reason: `${DEPLOY_MARKER} is in the title or the description` };
  const type = commitType(title);
  if (type !== "feat" && type !== "fix")
    return {
      deploy: false,
      reason: `type "${type ?? "unknown"}" is neither feat nor fix, and the pull request has no ${DEPLOY_MARKER}`,
    };
  if (addsNewsLine(changes, readFile))
    return { deploy: true, reason: `${type}: the pull request adds a news fragment with a title` };
  return {
    deploy: false,
    reason: `${type}: the pull request adds no news fragment with a title (add one, or ${DEPLOY_MARKER})`,
  };
}

/**
 * The order of one run against the deployed commit (FR-QG-14: an automatic run never replaces a newer deployed commit with an older
 * one; a deploy that brings a migration is marked for a backup, AC 4; the backup line of the summary says which environment takes it).
 * `compare` is the compare API of recorded...sha; `recordedOnDev` says the recorded commit lies on dev (a branch deployed by hand does
 * not count, AC 7: the next marked merge replaces it).
 * @returns {{skip: boolean, migrate: boolean, reason: string}}
 */
export function orderVerdict({ recorded, sha, automatic, compare, recordedOnDev }) {
  if (!recorded)
    return {
      skip: false,
      migrate: true,
      reason: "no deployed commit is recorded on this host, so the deploy counts as a migration",
    };
  if (automatic && compare.status === "behind" && recordedOnDev)
    return {
      skip: true,
      migrate: false,
      reason: `${sha} is older than the deployed commit ${recorded}: an automatic run never replaces a newer commit`,
    };
  const migrate =
    compare.files.length >= COMPARE_FILE_LIMIT ||
    compare.files.some((file) => MIGRATION_INPUTS.some((dir) => file.filename.startsWith(dir)));
  return {
    skip: false,
    migrate,
    reason: migrate
      ? "the deploy changes the migrations or their inputs (Keycloak, db-init)"
      : "no change under the migrations or their inputs",
  };
}

/** The issue numbers that a pull request body names with a closing or a partial keyword (Closes, Fixes, Resolves, Refs), sorted. */
const ISSUE_REFERENCE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?)\s*:?\s+#(\d+)\b/gi;
export function issueNumbers(body = "") {
  const found = new Set();
  for (const match of stripHtmlComments(body).matchAll(ISSUE_REFERENCE))
    found.add(Number(match[1]));
  return [...found].sort((a, b) => a - b);
}

/**
 * The commits a deploy reports (AC 6): those after the previously deployed commit that dev has and main does not. `since` is the
 * commit list of compare(previous...deployed), `notInMain` that of compare(main...deployed); the deployed commit itself is always in.
 */
export function reportedCommits({ deployed, since, notInMain }) {
  const outside = new Set(notInMain);
  return [...new Set([deployed, ...since.filter((sha) => outside.has(sha))])];
}

/** The comment one issue gets for one deploy: date, time (UTC) and version, and a hidden marker that makes a rerun idempotent. */
export function commentText({ now, version, sha }) {
  const iso = now.toISOString();
  return [
    `Deployed to the test environment on ${iso.slice(0, 10)} at ${iso.slice(11, 16)} UTC, version ${version} (commit ${sha.slice(0, 7)}).`,
    "",
    commentMarker(sha),
  ].join("\n");
}
