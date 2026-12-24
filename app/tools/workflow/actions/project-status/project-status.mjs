// Moves the project status on PR events (US-DEV-05); run by .github/workflows/project-status.yml with a GitHub App
// token in GH_TOKEN. Usage: node project-status.mjs event <event.json>   |   node project-status.mjs check
//                         |   node project-status.mjs close   (CLOSE_ISSUES="3 5", PR_NUMBER; the job token in GH_TOKEN)
// A merged PR into main releases issues (issue 2696): `event` writes the open ones as `close=<n> <n>` to GITHUB_OUTPUT, and the
// next step closes them with `close`, because the job token, not the App token, has the issues permission.
import { appendFileSync, readFileSync } from "node:fs";
import { json, realClient } from "../../claim/lib/claim-client.mjs";
import { listBoardItems, projectMeta, STATUS_FIELD } from "../../claim/lib/board-client.mjs";
import { setItemOptions } from "./item-options.mjs";
import {
  applyChanges,
  closedChanges,
  drift,
  releasedOpenIssues,
  STATUS,
  transitions,
} from "./project-status-lib.mjs";
import { isEntryPoint } from "../../../check/shared/entry-point.mjs";

const OWNER = "PflanzenDex";

/** Every issue on the board, as { id, issue, status, priority, epic, typ, release } (pages of 100, see board-client.mjs). */
export const loadItems = (client) => listBoardItems(client, OWNER);

/** The options of the project field Release in their board order (R0 first); the board, not a milestone, holds it. */
export async function releaseOrder(client) {
  const meta = await projectMeta(client, OWNER);
  return (meta.fields.find((f) => f.name === "Release")?.options ?? []).map((o) => o.name);
}

/** Issue numbers among `numbers` that are open project items without a priority (epics need none). `items` saves a second listing. */
export async function missingPriority(client, numbers, items) {
  const list = items ?? (await loadItems(client));
  return numbers.filter((n) => {
    const item = list.find((i) => i.issue === n);
    return item && !item.priority && !item.epic;
  });
}

/** The moves of one request (issue 1929). The release of 0.3.0 had 105 moves, one request each, and hit the job limit. */
export const BATCH = 25;

/**
 * Sets the statuses `changes`, up to BATCH in one request, and logs each move once its request is done. A failed request does
 * not stop the others; at the end the call throws and names every issue whose move is not confirmed (P-10). A rerun is safe:
 * the changes come from the board as it is then, so only the items that are still behind come back.
 */
export async function setStatuses(client, items, changes) {
  if (!changes.length) return;
  const meta = await projectMeta(client, OWNER);
  const field = meta.fields.find((f) => f.name === STATUS_FIELD);
  const moves = changes.map(({ issue, status }) => {
    const option = field.options.find((o) => o.name === status);
    if (!option) throw new Error(`project field "${STATUS_FIELD}" has no option "${status}"`);
    const item = items.find((i) => i.issue === issue);
    return { issue, itemId: item.id, optionId: option.id, line: `${item.status} -> ${status}` };
  });
  const failed = [];
  for (let at = 0; at < moves.length; at += BATCH) {
    const batch = moves.slice(at, at + BATCH);
    try {
      await setItemOptions(client, { projectId: meta.id, fieldId: field.id, moves: batch });
      for (const { issue, line } of batch) console.log(`#${issue}: ${line}`);
    } catch (e) {
      failed.push(...batch.map((m) => m.issue));
      console.error(`project-status: ${batch.length} move(s) not confirmed: ${e.message}`);
    }
  }
  if (failed.length)
    throw new Error(
      `${failed.length} of ${moves.length} board moves are not confirmed: ${failed.map((n) => `#${n}`).join(" ")}. Rerun the job: it moves only what is still behind.`,
    );
}

const OPEN_ISSUES = ["issue", "list", "--state", "open", "--limit", "1000", "--json", "number"];
const NUMBER = /^[1-9][0-9]*$/;

/** Closes the released issues `list` ("3 5") as completed, with a comment that names the PR; only numbers pass (issue 2696). */
export async function closeIssues(client, list = "", prNumber = "") {
  const numbers = list.split(/\s+/).filter(Boolean);
  if (numbers.some((n) => !NUMBER.test(n)) || !NUMBER.test(prNumber)) {
    console.error(
      `project-status close: CLOSE_ISSUES "${list}" and PR_NUMBER "${prNumber}" must be numbers`,
    );
    return 2;
  }
  for (const n of numbers) {
    await client.run("gh", [
      "issue",
      "close",
      n,
      "--reason",
      "completed",
      "--comment",
      `Released with #${prNumber}: the board status is Done (US-DEV-05).`,
    ]);
    console.log(`#${n}: closed`);
  }
  return 0;
}

/** The close reason (gh stateReason) of each issue among `numbers` that is closed: one `gh issue view` each, for the few Todo or In Progress items. */
async function closedReasons(client, numbers) {
  const reasons = new Map();
  for (const n of numbers) {
    const issue = await json(client, ["issue", "view", String(n), "--json", "state,stateReason"]);
    if (issue.state === "CLOSED") reasons.set(n, issue.stateReason);
  }
  return reasons;
}

/** Moves the status for the PR of one event (`file`: the event JSON); a merged release also writes the issues to close. */
async function moveOnEvent(client, items, file, env) {
  const { pull_request: p } = JSON.parse(readFileSync(file, "utf8"));
  const pr = {
    number: p.number,
    body: p.body,
    base: p.base.ref,
    head: p.head?.ref,
    merged: p.merged,
  };
  const open = await json(client, [
    "pr",
    "list",
    "--state",
    "open",
    "--limit",
    "300",
    "--json",
    "number,body",
  ]);
  // Any closed PR first moves the Todo and In Progress items whose issue is closed without a keyword (issue 3192); the
  // PR's own transitions follow on the items as they are then. One change per issue: the PR's transition wins.
  const openIssues = new Set((await json(client, OPEN_ISSUES)).map((i) => i.number));
  const stale = items
    .filter(
      (i) =>
        (i.status === STATUS.todo || i.status === STATUS.inProgress) && !openIssues.has(i.issue),
    )
    .map((i) => i.issue);
  const sweep = closedChanges(items, await closedReasons(client, stale));
  const moved = transitions(pr, applyChanges(items, sweep), open);
  // The list to close is written before the moves, so the workflow can close the issues although a move failed (issue 1929).
  if (pr.merged && pr.base === "main") {
    const close = releasedOpenIssues(pr, items, openIssues);
    console.log(
      `released and still open: ${close.length ? close.map((n) => `#${n}`).join(" ") : "none"}`,
    );
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `close=${close.join(" ")}\n`);
  }
  await setStatuses(client, items, [
    ...sweep.filter((s) => !moved.some((m) => m.issue === s.issue)),
    ...moved,
  ]);
  return 0;
}

export async function main(argv, client = realClient(), env = process.env) {
  const [mode, file] = argv;
  if (mode === "close") return closeIssues(client, env.CLOSE_ISSUES, env.PR_NUMBER);
  const items = await loadItems(client);
  if (mode === "event") return moveOnEvent(client, items, file, env);
  if (mode === "check") {
    // Every PR, not the newest few hundred: a closing PR of an old issue decides its drift (issue 3192; 1472 PRs at the time).
    const all = await json(client, [
      "pr",
      "list",
      "--state",
      "all",
      "--limit",
      "5000",
      "--json",
      "number,body,state,baseRefName",
    ]);
    const prs = all.map((p) => ({ ...p, base: p.baseRefName, state: p.state.toLowerCase() }));
    const openIssues = await json(client, OPEN_ISSUES);
    const open = new Set(openIssues.map((i) => i.number));
    const found = drift(
      items.map((i) => ({ ...i, open: open.has(i.issue) })),
      prs,
    );
    for (const f of found) console.log(`#${f.issue}: ${f.problem}`);
    console.log(`${found.length} drift finding(s).`);
    return found.length ? 1 : 0;
  }
  console.error("usage: project-status.mjs event <event.json> | check | close");
  return 2;
}

if (isEntryPoint(import.meta.url)) process.exit(await main(process.argv.slice(2)));
