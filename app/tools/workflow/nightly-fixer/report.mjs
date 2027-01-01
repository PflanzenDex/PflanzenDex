// US-QG-02 (issue 2670): the report the fixer agent writes next to its patches. It is checked strictly, key by key,
// before the publish job acts on it: an unknown key, an unplanned job, a token or an oversized text is refused.

export const REPORT_SCHEMA = 1;
export const OUTCOMES = Object.freeze(["flake", "fix", "gate", "unfixed"]);
export const LIMITS = Object.freeze({ bytes: 60_000, cause: 2_000, excerpt: 8_000 });

const TOP_KEYS = ["entries", "run_id", "schema"];
const ENTRY_KEYS = ["cause", "job", "log_excerpt", "outcome", "patch"];
const PATCH_PATH = /^patches\/[a-z0-9-]+\.diff$/;
// The credential shapes of GitHub (server, personal, OAuth, user-to-server, refresh) and Anthropic, and a private key.
const TOKENS = [
  /sk-ant-/,
  /\bghs_[A-Za-z0-9]/,
  /\bghp_[A-Za-z0-9]/,
  /\bgho_[A-Za-z0-9]/,
  /\bghu_[A-Za-z0-9]/,
  /\bghr_[A-Za-z0-9]/,
  /github_pat_/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

/** One line, whatever the agent wrote: a line break would start a new line of the log, where a workflow command can sit. */
export function oneLine(text) {
  return String(text).replace(/\r/g, "\\r").replace(/\n/g, "\\n");
}

/** A report that is refused; the code names the rule that failed. */
export class ReportError extends Error {
  constructor(code, message) {
    super(oneLine(message));
    this.name = "ReportError";
    this.code = code;
  }
}

/** True when the text holds a credential shape (Anthropic, GitHub or a private key). */
export function findToken(text) {
  return TOKENS.some((pattern) => pattern.test(String(text)));
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(object, keys) {
  const have = Object.keys(object).sort();
  return have.length === keys.length && have.every((key, index) => key === keys[index]);
}

function checkPatchRule(entry) {
  const needsPatch = entry.outcome === "fix" || entry.outcome === "gate";
  if (needsPatch && (typeof entry.patch !== "string" || !PATCH_PATH.test(entry.patch))) {
    throw new ReportError(
      "patch-rule",
      `${entry.job}: a ${entry.outcome} needs a patch under patches/`,
    );
  }
  if (!needsPatch && entry.patch !== null) {
    throw new ReportError("patch-rule", `${entry.job}: a ${entry.outcome} has no patch`);
  }
}

function checkEntry(entry, jobs, seen) {
  if (!isPlainObject(entry) || !hasExactKeys(entry, ENTRY_KEYS)) {
    throw new ReportError(
      "invalid-shape",
      "an entry has other keys than job, outcome, cause, log_excerpt and patch",
    );
  }
  if (!jobs.includes(entry.job))
    throw new ReportError("unknown-job", `${entry.job} is not a failed job of this run`);
  if (seen.has(entry.job)) throw new ReportError("duplicate-job", `${entry.job} has two entries`);
  seen.add(entry.job);
  if (!OUTCOMES.includes(entry.outcome))
    throw new ReportError("bad-outcome", `${entry.job}: ${entry.outcome}`);
  if (typeof entry.cause !== "string" || entry.cause.trim() === "") {
    throw new ReportError("invalid-shape", `${entry.job}: the cause is empty`);
  }
  if (typeof entry.log_excerpt !== "string") {
    throw new ReportError("invalid-shape", `${entry.job}: the log excerpt is not text`);
  }
  if (entry.cause.length > LIMITS.cause || entry.log_excerpt.length > LIMITS.excerpt) {
    throw new ReportError("too-long", `${entry.job}: a text is over its limit`);
  }
  checkPatchRule(entry);
  if (findToken(entry.cause) || findToken(entry.log_excerpt)) {
    throw new ReportError("token-found", `${entry.job}: a credential shape in the text`);
  }
  return {
    job: entry.job,
    outcome: entry.outcome,
    cause: entry.cause,
    logExcerpt: entry.log_excerpt,
    patchPath: entry.patch,
  };
}

/** Parses and checks the report text of one run; returns the entries, or throws a ReportError with a code. */
export function parseReport(text, { runId, jobs }) {
  const value = String(text);
  if (Buffer.byteLength(value) > LIMITS.bytes)
    throw new ReportError("too-large", "the report is too large");
  let data;
  try {
    data = JSON.parse(value);
  } catch (error) {
    throw new ReportError("invalid-json", error.message);
  }
  if (!isPlainObject(data) || !hasExactKeys(data, TOP_KEYS) || data.schema !== REPORT_SCHEMA) {
    throw new ReportError("invalid-shape", "the report has other top-level keys or another schema");
  }
  if (data.run_id !== String(runId))
    throw new ReportError("wrong-run", `the report is for run ${data.run_id}`);
  if (!Array.isArray(data.entries) || data.entries.length === 0) {
    throw new ReportError("invalid-shape", "the report has no entries");
  }
  const seen = new Set();
  const entries = data.entries.map((entry) => checkEntry(entry, jobs, seen));
  const missing = jobs.filter((job) => !seen.has(job));
  if (missing.length > 0)
    throw new ReportError("missing-job", `no entry for ${missing.join(", ")}`);
  return { entries };
}
