// US-QG-02 (issue 2670): which jobs of the Nightly run the nightly fixer may repair, how GitHub names them,
// and which failures already have an open issue from the fixer.

/** The jobs of nightly.yml that get a fix attempt; each one runs a make target there. */
export const FIXABLE_JOBS = Object.freeze([
  "suite",
  "coverage",
  "lighthouse",
  "lighthouse-signed",
  "perf",
  "image-scan",
  "e2e",
  "a11y-shard",
  "a11y-conformance",
  "nightly-a11y",
]);

/** Jobs that report or compare; they never start a fix attempt. */
const IGNORED_JOBS = new Set(["report", "nightly-a11y-report", "e2e-compare"]);

/** Conclusions that count as a failure: a cancelled job is a failure too (US-QG-02). */
const FAILING = new Set(["failure", "cancelled", "timed_out", "startup_failure"]);

const MATRIX_NAMES = [
  [/^suite \((base|web|static)\)$/, "suite"],
  [/^e2e shard \d+$/, "e2e"],
  [/^a11y shard \d+$/, "a11y-shard"],
];

/** The login of the GitHub App that opens the fixer's issues (AGENT_APP_ID, pflanzendex-agent). */
export const DEFAULT_AUTHOR = "pflanzendex-agent[bot]";

/** Maps a GitHub job name to a fixable job id, an ignored job or an unknown name. */
export function classifyJobName(name) {
  const text = String(name ?? "").trim();
  for (const [pattern, id] of MATRIX_NAMES) {
    if (pattern.test(text)) return { kind: "fixable", id };
  }
  if (FIXABLE_JOBS.includes(text)) return { kind: "fixable", id: text };
  if (IGNORED_JOBS.has(text)) return { kind: "ignored" };
  return { kind: "unknown" };
}

/** Drops the derived jobs whose failure comes from a job that also failed, and keeps the FIXABLE_JOBS order. */
export function applyDerivedRules(failed) {
  const set = new Set(failed);
  if (set.has("a11y-shard") || set.has("a11y-conformance")) set.delete("nightly-a11y");
  if (set.has("suite")) set.delete("coverage");
  return FIXABLE_JOBS.filter((id) => set.has(id));
}

/** The failing fixable jobs of a run, given the jobs the GitHub API returns, and the unknown failing names. */
export function selectFailures(apiJobs) {
  const failed = new Set();
  const unknown = [];
  for (const job of apiJobs) {
    if (!FAILING.has(job.conclusion)) continue;
    const named = classifyJobName(job.name);
    if (named.kind === "unknown") unknown.push(job.name);
    else if (named.kind === "fixable") failed.add(named.id);
  }
  return { failed: applyDerivedRules([...failed]), unknown };
}

/** A login without the "app/" prefix that gh and the REST API add, and without the "[bot]" suffix. */
export function normaliseLogin(login) {
  return String(login ?? "")
    .replace(/^app\//, "")
    .replace(/\[bot\]$/, "");
}

/** The two marker lines that every issue of the fixer ends with (US-QG-02). */
export function markerLines(job, runId) {
  return [`Nightly-fixer-job: ${job}`, `Nightly-fixer-run: ${runId}`];
}

/** The last two non-empty lines of a body, trimmed. Markers count only there, so prose cannot fake one (US-QG-02). */
function closingLines(body) {
  return String(body ?? "")
    .split(/\r?\n/)
    .map((text) => text.trim())
    .filter((text) => text !== "")
    .slice(-2);
}

/** The job and run a fixer issue carries in its last two lines, or null when the pair is not there. */
export function markerOf(body) {
  const [jobLine, runLine] = closingLines(body);
  const job = /^Nightly-fixer-job: ([a-z0-9-]+)$/.exec(jobLine ?? "");
  const run = /^Nightly-fixer-run: (\d+)$/.exec(runLine ?? "");
  return job && run ? { job: job[1], run: run[1] } : null;
}

/** True when the last two non-empty lines of a body are the given two lines, in that order. */
export function endsWithLines(body, first, second) {
  const [a, b] = closingLines(body);
  return a === first && b === second;
}

/** True when the last non-empty line of a body is the given line (a comment ends with its run marker). */
export function endsWithLine(body, line) {
  return closingLines(body).at(-1) === line;
}

/** The login of an issue author: gh gives an object with a login, a test may give the login itself. */
export function loginOf(author) {
  return normaliseLogin(typeof author === "string" ? author : author?.login);
}

/**
 * True when the author is the App itself: gh writes `app/<name>` and the REST API `<name>[bot]` for an App. A plain
 * `<name>` is a person's login, which anyone could register, so it never counts.
 */
export function isAppAuthor(author, app) {
  const login = typeof author === "string" ? author : author?.login;
  const name = normaliseLogin(app);
  return login === `app/${name}` || login === `${name}[bot]`;
}

/** Decides which failed jobs get a fix attempt: a job with an open issue of the fixer is skipped. */
export function planFixes({ failed, issues, author = DEFAULT_AUTHOR }) {
  const mine = issues.filter(
    (issue) =>
      isAppAuthor(issue.author, author) && (issue.state === undefined || issue.state === "OPEN"),
  );
  const fix = [];
  const skipped = [];
  for (const job of failed) {
    const blocking = mine.find((issue) => markerOf(issue.body)?.job === job);
    if (blocking) skipped.push({ job, issue: blocking.number });
    else fix.push(job);
  }
  return { fix, skipped };
}

export const NIGHTLY_WORKFLOW_PATH = ".github/workflows/nightly.yml";

/** The problems that make a run unfit for the fixer: another workflow, branch, repository or conclusion. */
export function checkRun(run, { repo, branch = "dev" }) {
  const repos = [run?.repository?.full_name, run?.head_repository?.full_name];
  const checks = [
    [run?.path === NIGHTLY_WORKFLOW_PATH, `the run is not from ${NIGHTLY_WORKFLOW_PATH}`],
    [run?.head_branch === branch, `the run is not on ${branch}`],
    [repos.every((name) => name === repo), `the run is not from ${repo}`],
    [
      run?.conclusion === "failure",
      `the run did not fail (conclusion ${run?.conclusion ?? "none"})`,
    ],
  ];
  return checks.filter(([ok]) => !ok).map(([, problem]) => problem);
}

/**
 * The plan of one nightly run: the jobs the fixer works on, the ones skipped for an open issue, and the reasons a run
 * is refused. An unknown failing job refuses the plan, so that it is seen (P-10).
 */
export function buildPlan({ run, jobs, openIssues, repo, author = DEFAULT_AUTHOR }) {
  const problems = checkRun(run, { repo });
  if (problems.length > 0) return { ok: false, problems };
  const { failed, unknown } = selectFailures(jobs);
  if (unknown.length > 0)
    return { ok: false, problems: [`unknown failing job: ${unknown.join(", ")}`] };
  const { fix, skipped } = planFixes({ failed, issues: openIssues, author });
  return {
    ok: true,
    runId: String(run.id),
    headSha: run.head_sha,
    failed,
    fix,
    skipped,
    problems: [],
  };
}
