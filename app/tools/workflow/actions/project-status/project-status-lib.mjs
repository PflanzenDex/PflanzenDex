// Pure rules of the project status machine (workflow project-status.yml). The status follows the pull requests:
//   PR into dev merged                      -> On dev   (issues named by "Closes #n"; GitHub closes them, dev is the default branch)
//   PR into dev closed without a merge      -> Todo     (unless another open PR still names the issue)
//   release PR dev -> main merged           -> Done     (every item that is On dev; the issues still open are closed)
//   hotfix PR into main merged (head not dev) -> Done   (only the issues it names; they are closed)
//   any closed PR, issue closed while Todo or In Progress (no closing keyword, issue 3192):
//                                              completed -> On dev, duplicate or not planned -> Done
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

/** Close reasons that mean "not worked on" (the issue is closed, the work is not in dev): they end in Done, not On dev. */
const NOT_DONE_REASONS = new Set(["NOT_PLANNED", "DUPLICATE"]);

/**
 * Status changes for items still Todo or In Progress whose issue is closed (issue 3192: a closed issue without a closing
 * keyword). `closed`: Map of issue number -> close reason (gh stateReason: COMPLETED, NOT_PLANNED, DUPLICATE). Completed
 * moves to On dev, duplicate and not planned to Done; another or missing reason changes nothing (the drift check reports it).
 */
export function closedChanges(items, closed) {
  return items.flatMap((i) => {
    const active = i.status === STATUS.todo || i.status === STATUS.inProgress;
    const reason = closed.get(i.issue);
    if (!active || !reason) return [];
    if (NOT_DONE_REASONS.has(reason)) return [{ issue: i.issue, status: STATUS.done }];
    return reason === "COMPLETED" ? [{ issue: i.issue, status: STATUS.onDev }] : [];
  });
}

/** The items with the status changes applied; the input is not changed. */
export function applyChanges(items, changes) {
  const next = new Map(changes.map((c) => [c.issue, c.status]));
  return items.map((i) => (next.has(i.issue) ? { ...i, status: next.get(i.issue) } : i));
}

/**
 * Issues a merged PR into main releases and that are still open, so they are closed: the items `transitions` moves to Done
 * plus, for a hotfix, the issues it names that are not on the board or are Done already, and, for the release PR, the items
 * that are Done already: a run that stopped after its moves is repeated and finds its issues only there (issue 1929).
 * `open`: numbers of open issues.
 */
export function releasedOpenIssues(pr, items, open) {
  if (!pr.merged || pr.base !== "main") return [];
  const moved = transitions(pr, items).map((c) => c.issue);
  const done = items.filter((i) => i.issue && i.status === STATUS.done).map((i) => i.issue);
  const named = pr.head === "dev" ? done : closedIssues(pr);
  return [...new Set([...moved, ...named])].filter((n) => open.has(n)).sort((a, b) => a - b);
}

/** The problems of a closed item or an open On dev item (issue 3192), `refs`: the PRs that name the issue. */
function issueStateProblems(item, refs) {
  return [
    // A closed issue still Todo or In Progress: the next PR event moves it (closedChanges), until then the check names it.
    item.open === false &&
      (item.status === STATUS.todo || item.status === STATUS.inProgress) &&
      `closed but ${item.status}`,
    // On dev means merged and closed (issue 2696): an open On dev issue is one no merged PR closed with a closing keyword.
    item.status === STATUS.onDev &&
      item.open &&
      !refs.some((p) => p.state === "merged") &&
      "open but On dev, and no merged PR closes it",
  ].filter(Boolean);
}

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
    ...issueStateProblems(item, refs),
  ].filter(Boolean);
}

/**
 * Drift report: items whose status contradicts the pull requests, open items without a status, or items without a
 * priority. `prs`: all PRs as { number, base, state: "open"|"merged"|"closed", body }. `item.open` is set by the check
 * (project-status.mjs); a closed item without a status is not reported (FR-DEV-10 (e)).
 */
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
