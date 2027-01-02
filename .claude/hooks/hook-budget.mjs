// The time one hook call may spend on git (US-QG-07, issue 3431, round 4). Claude Code cancels a command hook that runs past its
// timeout (20 s for guard-bash and after-bash), and a cancelled PreToolUse hook does not block the call. So the check of these two
// events runs on a budget of 15 s: each git call takes at most the time left, and a check with no time left throws BudgetSpent. The
// caller answers it as a failed check (guard-bash denies, after-bash blocks); the first failure ends the check.
export const BUDGET_MS = 15000;

export class BudgetSpent extends Error {
  constructor() {
    super("the time budget of the gate check is spent (issue 3431)");
    this.name = "BudgetSpent";
  }
}

let deadline = Infinity;

// Starts the budget of one hook call. Without a start, a call has no budget (the other events keep their own timeouts).
export function startBudget(ms = BUDGET_MS) {
  deadline = Date.now() + ms;
}

// The timeout of one call in milliseconds: `cap`, or the time left when that is less. Throws BudgetSpent when no time is left.
export function timeLeft(cap) {
  const left = deadline - Date.now();
  if (left <= 0) throw new BudgetSpent();
  return Math.min(cap, Math.floor(left));
}

// Whether the budget is spent. Some callers catch every error of a git call and read it as "no answer" (fail closed or open by
// their own rule), so a budget error can be swallowed. The hook therefore checks the deadline once more at the end of the call and
// refuses a check that ended after it, whatever the check decided (run.mjs).
export function budgetOver() {
  return Date.now() >= deadline;
}
