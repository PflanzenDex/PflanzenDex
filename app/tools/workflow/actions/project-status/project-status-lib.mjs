// Pure rules of the project status machine (workflow project-status.yml). The status follows the pull requests:
//   PR into dev merged                      -> On dev   (issues named by "Closes #n"; GitHub closes them, dev is the default branch)
//   PR into dev closed without a merge      -> Todo     (unless another open PR still names the issue)
//   release PR dev -> main merged           -> Done     (every item that is On dev; the issues still open are closed)
//   hotfix PR into main merged (head not dev) -> Done   (only the issues it names; they are closed)
// "On dev" = merged into dev, "Done" = released (owner decision 2026-11-29, issue 2696).
// No I/O here; project-status.mjs reads the event, writes the project and closes the issues.
export const STATUS = { todo: "Todo", inProgress: "In Progress", onDev: "On dev", done: "Done" };

/** What to do about a ticket without a priority; the rule itself is in docs/guides/operations/parallel-work.md ("Priority"). */
export const PRIORITY_HINT =
  "no priority: set the project field Priority (P0 critical, P1 high, P2 normal, P3 low; rule in docs/guides/operations/parallel-work.md)";

const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi;

/** Issue numbers a PR closes, from its body. Only closing keywords count: a story key in a title is too loose. */
export function closedIssues(pr) {
  return [...new Set([...(pr.body ?? "").matchAll(CLOSING)].map((m) => Number(m[1])))];
}

const REFERS = /\b(?:refs?|references?)\s*:?\s+#(\d+)\b/gi;

/** Issue numbers a PR refers to with `Refs #n` (a partial step). They link the PR for the drift check, never close it. */
export function referredIssues(pr) {
  return [...new Set([...(pr.body ?? "").matchAll(REFERS)].map((m) => Number(m[1])))];
}

/**
 * Status changes for a closed pull request.
 * `items`: project items as { issue, status }; `openPrs`: other open PRs as { number, body }.
 * Returns [{ issue, status }] only for items whose status actually changes.
 */
export function transitions(pr, items, openPrs = []) {
  const byIssue = new Map(items.map((i) => [i.issue, i]));
  const set = (issue, status) => {
    const item = byIssue.get(issue);
    return item && item.status !== status ? [{ issue, status }] : [];
  };
  if (pr.merged && pr.base === "main") {
    // A hotfix branch into main releases only what it names; only the release PR from dev releases everything On dev.
    if (pr.head !== "dev") return closedIssues(pr).flatMap((n) => set(n, STATUS.done));
    return items
      .filter((i) => i.status === STATUS.onDev)
      .map((i) => ({ issue: i.issue, status: STATUS.done }));
  }
  if (pr.base !== "dev") return [];
  const named = closedIssues(pr);
  if (pr.merged) return named.flatMap((n) => set(n, STATUS.onDev));
  const stillOpen = new Set(openPrs.filter((p) => p.number !== pr.number).flatMap(closedIssues));
  return named
    .filter((n) => !stillOpen.has(n))
    .flatMap((n) => (byIssue.get(n)?.status === STATUS.inProgress ? set(n, STATUS.todo) : []));
}

/**
 * Issues a merged PR into main releases and that are still open, so they are closed: the items `transitions` moves to Done
 * plus, for a hotfix, the issues it names that are not on the board or are Done already. `open`: numbers of open issues.
 */
export function releasedOpenIssues(pr, items, open) {
  if (!pr.merged || pr.base !== "main") return [];
  const moved = transitions(pr, items).map((c) => c.issue);
  const named = pr.head === "dev" ? [] : closedIssues(pr);
  return [...new Set([...moved, ...named])].filter((n) => open.has(n)).sort((a, b) => a - b);
}

/**
 * Drift report: items whose status contradicts the pull requests, open items without a status, or items without a
 * priority. `prs`: all PRs as { number, base, state: "open"|"merged"|"closed", body }. `item.open` is set by the check
 * (project-status.mjs); a closed item without a status is not reported (FR-DEV-10 (e)).
 */
/** The problems of one item's status against the PRs, in report order (no priority is checked by `drift`). */
function statusProblems(item, prs) {
  const refs = prs.filter((p) => closedIssues(p).includes(item.issue));
  // An open PR counts when it closes the issue or refers to it (Refs #n, a partial step, US-DEV-08); a merge counts only with a closing keyword.
  const open = prs.some(
    (p) => p.state === "open" && (refs.includes(p) || referredIssues(p).includes(item.issue)),
  );
  const merged = refs.some((p) => p.state === "merged" && p.base === "dev");
  return [
    !item.status && item.open && "no status",
    // Done means released, so a Done issue is closed (issue 2696); an open one was reopened or never closed.
    item.status === STATUS.done && item.open && "Done but the issue is open",
    item.status === STATUS.inProgress && !open && "In Progress without an open PR",
    item.status === STATUS.todo && open && "Todo but an open PR names it",
    item.status === STATUS.todo && !open && merged && "Todo but a PR into dev is merged",
  ].filter(Boolean);
}

export function drift(items, prs) {
  const out = [];
  for (const item of items) {
    for (const problem of statusProblems(item, prs)) out.push({ issue: item.issue, problem });
    const active = item.status === STATUS.todo || item.status === STATUS.inProgress;
    if (active && !item.priority && !item.epic)
      out.push({ issue: item.issue, problem: "no priority" });
  }
  return out;
}
