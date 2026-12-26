// US-DEV-06, FR-DEV-05 (issue 3294): creates the GitHub release of a version tag that has none. semantic-release pushes the
// tag first and creates the release after it. When the second step fails, a repeated run takes the version as released, and
// the tag can never be deleted. The owner starts the workflow release.yml by hand with the tag; the job runs this script
// from dev, so a fix of the notes counts although the commit of the tag still has the old code. It only adds what is
// missing: a tag that is no version, does not exist, is not on main or has a release is refused.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import config from "../../app/config/project/release.config.js";
import { isEntryPoint } from "../../app/tools/check/shared/entry-point.mjs";
import { DATA_STATE_FILE, readDataState, renderDataState } from "./data-state-notes.mjs";
import { generateNotes } from "./release-notes.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SEMVER = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const REPO = new URL(config.repositoryUrl).pathname.slice(1).replace(/\.git$/, "");
const LOG_FORMAT = "--format=%H%x1f%cI%x1f%B%x1e";

/** Why the tag gets no release, or null. The facts are functions, so nothing is asked about a tag that is no version. */
export function refusal(tag, { exists, onMain, released }) {
  if (!SEMVER.test(tag)) return "RELEASE_TAG is not a version tag (vMAJOR.MINOR.PATCH)";
  if (!exists(tag)) return `the tag ${tag} does not exist`;
  if (!onMain(tag)) return `the tag ${tag} is not on main`;
  if (released(tag)) return `the tag ${tag} has a GitHub release already`;
  return null;
}

/** The commits of `git log` in LOG_FORMAT, in the shape semantic-release gives its plugins. */
export function parseCommits(log) {
  return log
    .split("\x1e")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash, committerDate, message] = entry.split("\x1f");
      return { hash, committerDate, message: message.trim(), gitTags: "" };
    });
}

const run = (command, args, options) =>
  execFileSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    ...options,
  });
const git = (...args) => run("git", args).trim();
const succeeds = (...args) => {
  try {
    run("git", args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

const facts = {
  exists: (tag) => succeeds("rev-parse", "--verify", "--quiet", `refs/tags/${tag}`),
  onMain: (tag) => succeeds("merge-base", "--is-ancestor", `refs/tags/${tag}`, "origin/main"),
  released: (tag) =>
    run("gh", ["api", "--paginate", `repos/${REPO}/releases?per_page=100`, "--jq", ".[].tag_name"])
      .split("\n")
      .includes(tag),
};

/** The notes of an existing tag: its commits since the version tag before it, and the data state recorded in it. */
async function notesOf(tag) {
  const previous = git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", `${tag}^`);
  const [, options] = config.plugins.find(([name]) => name.endsWith("/release-notes.mjs"));
  const context = {
    cwd: fileURLToPath(new URL("../../app", import.meta.url)),
    commits: parseCommits(git("log", LOG_FORMAT, `${previous}..${tag}`)),
    lastRelease: {
      gitTag: previous,
      gitHead: git("rev-parse", `${previous}^{commit}`),
    },
    nextRelease: {
      gitTag: tag,
      version: tag.slice(1),
      gitHead: git("rev-parse", `${tag}^{commit}`),
    },
    options: { repositoryUrl: config.repositoryUrl },
  };
  return generateNotes(options, context, () =>
    renderDataState(readDataState(() => git("show", `${tag}:${DATA_STATE_FILE}`))),
  );
}

function publish(tag, body) {
  const release = { tag_name: tag, name: tag, body, make_latest: "legacy" };
  const args = ["api", "--method", "POST", `repos/${REPO}/releases`, "--input", "-"];
  return run("gh", [...args, "--jq", ".html_url"], {
    input: JSON.stringify(release),
  }).trim();
}

if (isEntryPoint(import.meta.url)) {
  const tag = process.env.RELEASE_TAG ?? "";
  const reason = refusal(tag, facts);
  if (reason) {
    console.error(`missing-release: ${reason}`);
    process.exit(1);
  }
  const body = await notesOf(tag);
  if (process.env.DRY_RUN === "1") console.log(body);
  else console.log(`missing-release: created ${publish(tag, body)} (${body.length} characters)`);
}
