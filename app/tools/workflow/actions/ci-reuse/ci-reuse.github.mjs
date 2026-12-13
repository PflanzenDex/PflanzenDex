// The GitHub API reads of ci-reuse.mjs (issue 1608, issue 2861).

async function getJson(path, token, what) {
  const headers = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" };
  const res = await fetch(`https://api.github.com/repos/${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${res.status} for ${what}`);
  return res.json();
}

/** The check runs of one job on one commit. */
export async function fetchCheckRuns({ repo, sha, name, token }) {
  const path = `${repo}/commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&filter=all&per_page=100`;
  return (await getJson(path, token, `check runs of ${name}`)).check_runs;
}

/**
 * True while an earlier run of ci.yml on the same commit is queued or running. Only runs with a lower id count, so two
 * runs never wait for each other (issue 2861).
 */
export async function fetchEarlierRunGoing({ repo, sha, token, runId }) {
  const path = `${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&per_page=100`;
  const { workflow_runs: runs } = await getJson(path, token, `the runs of ${sha}`);
  return runs.some((r) => r.id < Number(runId) && r.status !== "completed");
}
