// US-DEV-05: the project status follows the pull requests
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyChanges,
  closedChanges,
  closedIssues,
  drift,
  releasedOpenIssues,
  transitions,
} from "./project-status-lib.mjs";
import { BATCH, closeIssues, main, missingPriority, setStatuses } from "./project-status.mjs";

const items = [
  { issue: 1, status: "In Progress" },
  { issue: 2, status: "In Progress" },
  { issue: 3, status: "On dev" },
  { issue: 4, status: "Todo" },
  { issue: 5, status: "Done" },
];

test("US-DEV-05: only closing keywords name an issue", () => {
  assert.deepEqual(closedIssues({ body: "Closes #1, fixes #2\nsee #9 and US-BES-01" }), [1, 2]);
  assert.deepEqual(closedIssues({ body: null }), []);
});

test("US-DEV-05: a PR merged into dev moves its issues to On dev", () => {
  const pr = { number: 10, body: "Closes #1\nCloses #3", base: "dev", merged: true };
  assert.deepEqual(transitions(pr, items), [{ issue: 1, status: "On dev" }]);
});

test("US-DEV-05: a PR closed without a merge sends In Progress back to Todo", () => {
  const pr = { number: 10, body: "Closes #1", base: "dev", merged: false };
  assert.deepEqual(transitions(pr, items), [{ issue: 1, status: "Todo" }]);
});

test("US-DEV-05: a closed PR keeps In Progress while another open PR names the issue", () => {
  const pr = { number: 10, body: "Closes #1", base: "dev", merged: false };
  assert.deepEqual(transitions(pr, items, [{ number: 11, body: "Closes #1" }]), []);
});

test("US-DEV-05: a closed unmerged PR never downgrades On dev", () => {
  const pr = { number: 10, body: "Closes #3", base: "dev", merged: false };
  assert.deepEqual(transitions(pr, items), []);
});

test("US-DEV-05: the release PR moves every On dev item to Done", () => {
  const pr = { number: 20, body: "", base: "main", head: "dev", merged: true };
  assert.deepEqual(transitions(pr, items), [{ issue: 3, status: "Done" }]);
});

test("US-DEV-05 (issue 2696): a hotfix into main moves only the issues it names to Done", () => {
  const pr = { number: 21, body: "Closes #1", base: "main", head: "hotfix/x", merged: true };
  assert.deepEqual(transitions(pr, items), [{ issue: 1, status: "Done" }]);
  assert.deepEqual(transitions({ ...pr, body: "Refs #3" }, items), []);
});

test("US-DEV-05 (issue 2696): a merged PR into main closes the released issues that are still open", () => {
  const release = { number: 20, body: "Closes #1", base: "main", head: "dev", merged: true };
  const open = new Set([1, 3, 4]);
  assert.deepEqual(releasedOpenIssues(release, items, open), [3]);
  assert.deepEqual(releasedOpenIssues(release, items, new Set()), []);
  // A repeated run finds its issues Done already (issue 1929).
  const moved = items.map((i) => (i.issue === 3 ? { ...i, status: "Done" } : i));
  assert.deepEqual(releasedOpenIssues(release, moved, open), [3]);
  const hotfix = {
    number: 21,
    body: "Closes #4\nCloses #99",
    base: "main",
    head: "hotfix/x",
    merged: true,
  };
  assert.deepEqual(releasedOpenIssues(hotfix, items, new Set([4, 99])), [4, 99]);
  assert.deepEqual(releasedOpenIssues({ ...hotfix, merged: false }, items, open), []);
  assert.deepEqual(releasedOpenIssues({ ...release, base: "dev" }, items, open), []);
});

test("US-DEV-05 (issue 2696): the event of a release PR writes the issues to close to GITHUB_OUTPUT", async () => {
  const dir = mkdtempSync(join(tmpdir(), "project-status-"));
  const event = join(dir, "event.json");
  const output = join(dir, "output");
  writeFileSync(output, "");
  writeFileSync(
    event,
    JSON.stringify({
      pull_request: {
        number: 20,
        body: "",
        base: { ref: "main" },
        head: { ref: "dev" },
        merged: true,
      },
    }),
  );
  const calls = [];
  const client = {
    async run(cmd, args) {
      const line = args.join(" ");
      calls.push(line);
      if (line.includes("items(first"))
        return graphqlBoard([
          { id: "a", content: { type: "Issue", number: 3 }, status: "On dev" },
          { id: "b", content: { type: "Issue", number: 4 }, status: "On dev" },
          { id: "c", content: { type: "Issue", number: 5 }, status: "Done" },
        ]);
      if (line.startsWith("pr list")) return "[]";
      if (line.startsWith("issue list --state open"))
        return JSON.stringify([{ number: 3 }, { number: 5 }]);
      if (line.includes("updateProjectV2ItemFieldValue") || line.includes("item-edit")) return "{}";
      if (line.includes("fields(first") || line.includes("projectV2(number"))
        return JSON.stringify({
          data: {
            organization: {
              projectV2: {
                id: "P",
                fields: {
                  nodes: [{ id: "F", name: "Status", options: [{ id: "o", name: "Done" }] }],
                },
              },
            },
          },
        });
      return "{}";
    },
  };
  const log = console.log;
  console.log = () => {};
  let code;
  try {
    code = await main(["event", event], client, { GITHUB_OUTPUT: output });
  } finally {
    console.log = log;
  }
  assert.equal(code, 0);
  assert.equal(
    readFileSync(output, "utf8"),
    "close=3 5\n",
    "5 is Done and open: a run before stopped",
  );
});

/** A board with `count` items On dev (issues 1 to count) and a gh that refuses the mutation of a request naming `refuse`. */
function boardOf(count, refuse) {
  const requests = [];
  const meta = {
    data: {
      organization: {
        projectV2: {
          id: "P",
          fields: { nodes: [{ id: "F", name: "Status", options: [{ id: "o", name: "Done" }] }] },
        },
      },
    },
  };
  const client = {
    async run(cmd, args) {
      if (!args.some((a) => a.includes("updateProjectV2ItemFieldValue")))
        return JSON.stringify(meta);
      const ids = args.filter((a) => /^i\d+=/.test(a)).map((a) => a.replace(/^i\d+=/, ""));
      requests.push(ids);
      return ids.includes(refuse)
        ? JSON.stringify({ data: {}, errors: [{ message: "Something went wrong" }] })
        : JSON.stringify({ data: {} });
    },
  };
  const numbers = Array.from({ length: count }, (_, i) => i + 1);
  return {
    client,
    requests,
    items: numbers.map((n) => ({ id: `item-${n}`, issue: n, status: "On dev" })),
    changes: numbers.map((n) => ({ issue: n, status: "Done" })),
  };
}

/** Runs `fn` with console.log and console.error captured; returns the log lines and the error it threw, if any. */
async function captured(fn) {
  const { log, error } = console;
  const lines = [];
  console.log = (...args) => lines.push(args.join(" "));
  console.error = () => {};
  try {
    await fn();
    return { lines };
  } catch (thrown) {
    return { lines, thrown };
  } finally {
    Object.assign(console, { log, error });
  }
}

test("US-DEV-05 (issue 1929): a release moves its 105 items in requests of 25, each item once, and logs each move", async () => {
  const { client, requests, items: board, changes } = boardOf(105);
  const { lines, thrown } = await captured(() => setStatuses(client, board, changes));
  assert.equal(thrown, undefined);
  assert.equal(BATCH, 25);
  assert.deepEqual(
    requests.map((r) => r.length),
    [25, 25, 25, 25, 5],
  );
  assert.deepEqual(
    requests.flat(),
    board.map((i) => i.id),
  );
  assert.equal(lines.length, 105);
  assert.equal(lines[104], "#105: On dev -> Done");
});

test("US-DEV-05 (issue 1929): a refused request fails the run and names its issues, the other requests still run (P-10)", async () => {
  const { client, requests, items: board, changes } = boardOf(52, "item-30");
  const { lines, thrown } = await captured(() => setStatuses(client, board, changes));
  assert.equal(requests.length, 3);
  assert.match(thrown.message, /^25 of 52 board moves are not confirmed: #26 #27 .* #50\. Rerun/);
  assert.equal(lines.length, 27, "only confirmed moves are logged as done");
  assert.ok(!lines.some((l) => l.startsWith("#30:")));
});

test("US-DEV-05 (issue 1929): the issues to close are written even when the board moves fail", async () => {
  const dir = mkdtempSync(join(tmpdir(), "project-status-"));
  const event = join(dir, "event.json");
  const output = join(dir, "output");
  writeFileSync(output, "");
  const pr = { number: 20, body: "", base: { ref: "main" }, head: { ref: "dev" }, merged: true };
  writeFileSync(event, JSON.stringify({ pull_request: pr }));
  const board = boardOf(1, "a");
  const client = {
    async run(cmd, args) {
      const line = args.join(" ");
      if (line.includes("items(first"))
        return graphqlBoard([{ id: "a", content: { type: "Issue", number: 3 }, status: "On dev" }]);
      if (line.startsWith("pr list")) return "[]";
      if (line.startsWith("issue list")) return JSON.stringify([{ number: 3 }]);
      return board.client.run(cmd, args);
    },
  };
  const { thrown } = await captured(() =>
    main(["event", event], client, { GITHUB_OUTPUT: output }),
  );
  assert.match(thrown.message, /1 of 1 board moves are not confirmed: #3\./);
  assert.equal(readFileSync(output, "utf8"), "close=3\n");
});

test("US-DEV-05 (issue 2696): close closes each released issue as completed and names the PR", async () => {
  const calls = [];
  const client = { run: async (cmd, args) => (calls.push([cmd, ...args]), "") };
  const log = console.log;
  console.log = () => {};
  try {
    assert.equal(await closeIssues(client, " 3  5 ", "20"), 0);
  } finally {
    console.log = log;
  }
  assert.deepEqual(
    calls.map((c) => c.slice(0, 6).join(" ")),
    ["gh issue close 3 --reason completed", "gh issue close 5 --reason completed"],
  );
  assert.ok(calls[0].at(-1).includes("#20"));
  assert.equal(await closeIssues(client, "", "20"), 0);
});

test("US-DEV-05 (issue 2696): close refuses anything but numbers and closes nothing", async () => {
  const calls = [];
  const client = { run: async (cmd, args) => (calls.push(args), "") };
  const err = console.error;
  console.error = () => {};
  try {
    assert.equal(await closeIssues(client, "3 $(rm -rf /)", "20"), 2);
    assert.equal(await closeIssues(client, "3", ""), 2);
  } finally {
    console.error = err;
  }
  assert.deepEqual(calls, []);
});

test("US-DEV-05 (issue 2696): drift names a Done item whose issue is open", () => {
  const dItems = [
    { issue: 5, status: "Done", priority: "P1 high", open: true },
    { issue: 6, status: "Done", priority: "P1 high", open: false },
    { issue: 7, status: "On dev", priority: "P1 high", open: false },
  ];
  assert.deepEqual(drift(dItems, []), [{ issue: 5, problem: "Done but the issue is open" }]);
});

test("US-DEV-05: other bases and unknown issues change nothing", () => {
  assert.deepEqual(
    transitions({ number: 1, body: "Closes #1", base: "feature", merged: true }, items),
    [],
  );
  assert.deepEqual(
    transitions({ number: 1, body: "Closes #99", base: "dev", merged: true }, items),
    [],
  );
});

test("US-DEV-05: drift names status contradicting the PRs and missing priority", () => {
  const pItems = [
    { issue: 1, status: "In Progress", priority: "P1 high" },
    { issue: 2, status: "Todo", priority: "P1 high" },
    { issue: 3, status: "Todo", priority: "P1 high" },
    { issue: 4, status: "Todo", priority: null },
    { issue: 6, status: "On dev", priority: null },
    { issue: 5, status: "Todo", priority: null, epic: true },
  ];
  const prs = [
    { number: 10, base: "dev", state: "merged", body: "Closes #1" },
    { number: 11, base: "dev", state: "open", body: "Closes #2" },
    { number: 12, base: "dev", state: "merged", body: "Closes #3" },
  ];
  assert.deepEqual(
    drift(pItems, prs).map((d) => `${d.issue}:${d.problem}`),
    [
      "1:In Progress without an open PR",
      "2:Todo but an open PR names it",
      "3:Todo but a PR into dev is merged",
      "4:no priority",
    ],
  );
});

/** The board as the paged GraphQL query answers it (board-client.mjs), from items in the { content, status, ... } shape. */
function graphqlBoard(items) {
  const field = (name) => (name ? { name } : null);
  const nodes = items.map((i) => ({
    id: i.id,
    content: { __typename: i.content.type, number: i.content.number },
    status: field(i.status),
    priority: field(i.priority),
    typ: field(i.typ),
    release: field(i.release),
  }));
  return JSON.stringify({
    data: {
      organization: {
        projectV2: { items: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } },
      },
    },
  });
}

test("US-DEV-05: missingPriority names open items without a priority, epics and unknown issues excluded", async () => {
  const list = [
    { id: "a", content: { type: "Issue", number: 1 }, status: "Todo", priority: "P1 high" },
    { id: "b", content: { type: "Issue", number: 2 }, status: "Todo" },
    { id: "c", content: { type: "Issue", number: 3 }, status: "Todo", typ: "Epic" },
  ];
  const client = { run: async () => graphqlBoard(list) };
  assert.deepEqual(await missingPriority(client, [1, 2, 3, 99]), [2]);
});

test("FR-DEV-10 (#1412): missingPriority with the items already read lists the board again for nothing", async () => {
  const client = {
    run: async () => {
      throw new Error("the board must not be listed a second time");
    },
  };
  const read = [{ id: "b", issue: 2, status: "Todo", priority: null, epic: false }];
  assert.deepEqual(await missingPriority(client, [2], read), [2]);
});

test("FR-DEV-10 (e): drift reports no status for an open item of any type, not for a closed one", () => {
  const sItems = [
    { issue: 7, priority: "P1 high", open: true },
    { issue: 8, epic: true, open: true },
    { issue: 9, priority: "P2 normal", open: false },
    { issue: 10, status: "Todo", priority: "P1 high", open: true },
  ];
  assert.deepEqual(drift(sItems, []), [
    { issue: 7, problem: "no status" },
    { issue: 8, problem: "no status" },
  ]);
});

test("FR-DEV-10 (e): status-check exits 1 and lists the open board item without a Status", async () => {
  const client = {
    async run(cmd, args) {
      const line = args.join(" ");
      if (line.includes("items(first"))
        return graphqlBoard([
          { id: "a", content: { type: "Issue", number: 7 }, priority: "P1 high" },
          { id: "b", content: { type: "Issue", number: 8 }, status: "Done" },
          { id: "c", content: { type: "Issue", number: 9 }, priority: "P2 normal" },
        ]);
      if (line.startsWith("issue list --state open"))
        return JSON.stringify([{ number: 7 }, { number: 8 }]);
      if (line.startsWith("pr list")) return "[]";
      throw new Error(`unexpected gh call: ${line}`);
    },
  };
  const lines = [];
  const log = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  let code;
  try {
    code = await main(["check"], client);
  } finally {
    console.log = log;
  }
  assert.equal(code, 1);
  assert.ok(lines.includes("#7: no status"));
  assert.ok(!lines.some((l) => /^#9:/.test(l)), "a closed item without a Status is not reported");
});

test("US-DEV-08: an open PR that only refers to the issue (Refs #n) is an open PR for the drift check", () => {
  const pItems = [
    { issue: 1, status: "In Progress", priority: "P1 high" },
    { issue: 2, status: "Todo", priority: "P1 high" },
  ];
  const prs = [
    { number: 30, base: "dev", state: "open", body: "Refs #1" },
    { number: 31, base: "dev", state: "open", body: "References #2" },
  ];
  assert.deepEqual(
    drift(pItems, prs).map((d) => `${d.issue}:${d.problem}`),
    ["2:Todo but an open PR names it"],
  );
});

test("US-DEV-08: a merged PR that only refers to the issue neither moves it to On dev nor counts as a merge for the drift check", () => {
  const pr = { number: 32, body: "Refs #4", base: "dev", merged: true };
  assert.deepEqual(transitions(pr, items), []);
  assert.deepEqual(
    drift(
      [{ issue: 4, status: "Todo", priority: "P1 high" }],
      [{ number: 32, base: "dev", state: "merged", body: "Refs #4" }],
    ),
    [],
  );
});

test("US-DEV-05 (#3192): a closed issue still in Todo or In Progress moves by its close reason", () => {
  const closed = new Map([
    [1, "COMPLETED"],
    [2, "NOT_PLANNED"],
    [4, "DUPLICATE"],
    [5, "COMPLETED"],
    [6, "COMPLETED"],
    [7, null],
  ]);
  const cItems = [
    { issue: 1, status: "In Progress" },
    { issue: 2, status: "Todo" },
    { issue: 3, status: "Todo" },
    { issue: 4, status: "In Progress" },
    { issue: 5, status: "On dev" },
    { issue: 6, status: "Done" },
    { issue: 7, status: "Todo" },
  ];
  assert.deepEqual(closedChanges(cItems, closed), [
    { issue: 1, status: "On dev" },
    { issue: 2, status: "Done" },
    { issue: 4, status: "Done" },
  ]);
});

test("US-DEV-05 (#3192): applyChanges returns the items with their new status", () => {
  assert.deepEqual(
    applyChanges(
      [
        { issue: 1, status: "Todo" },
        { issue: 2, status: "Todo" },
      ],
      [{ issue: 2, status: "Done" }],
    ),
    [
      { issue: 1, status: "Todo" },
      { issue: 2, status: "Done" },
    ],
  );
});

test("US-DEV-05 (#3192): drift names a closed Todo or In Progress issue and an open On dev issue no merged PR closes", () => {
  const dItems = [
    { issue: 20, status: "Todo", priority: "P1 high", open: false },
    { issue: 21, status: "In Progress", priority: "P1 high", open: false },
    { issue: 22, status: "On dev", priority: "P1 high", open: true },
    { issue: 23, status: "On dev", priority: "P1 high", open: true },
    { issue: 24, status: "On dev", priority: "P1 high", open: false },
  ];
  const prs = [{ number: 50, base: "dev", state: "merged", body: "Closes #23" }];
  assert.deepEqual(
    drift(dItems, prs).map((d) => `${d.issue}:${d.problem}`),
    [
      "20:closed but Todo",
      "21:In Progress without an open PR",
      "21:closed but In Progress",
      "22:open but On dev, and no merged PR closes it",
    ],
  );
});

/** A fake gh client for the event and check modes: the board, the open issues, the closed issues by number and the PRs. */
function statusClient({ board, closed = {}, openIssues = [], prs = [] }) {
  const field = (name, options) => ({ id: name, name, options });
  const meta = {
    data: {
      organization: {
        projectV2: {
          id: "P",
          fields: {
            nodes: [
              field("Status", [
                { id: "o1", name: "Todo" },
                { id: "o2", name: "In Progress" },
                { id: "o3", name: "On dev" },
                { id: "o4", name: "Done" },
              ]),
            ],
          },
        },
      },
    },
  };
  return {
    async run(cmd, args) {
      const line = args.join(" ");
      if (line.includes("items(first")) return graphqlBoard(board);
      if (line.includes("updateProjectV2ItemFieldValue") || line.includes("item-edit")) return "{}";
      if (line.includes("fields(first") || line.includes("projectV2(number"))
        return JSON.stringify(meta);
      if (line.startsWith("pr list")) return JSON.stringify(prs);
      if (line.startsWith("issue list --state open"))
        return JSON.stringify(openIssues.map((number) => ({ number })));
      if (line.startsWith("issue view ")) return JSON.stringify(closed[args[2]]);
      throw new Error(`unexpected gh call: ${line}`);
    },
  };
}

/** The event file of a closed PR, as the workflow passes it (GITHUB_EVENT_PATH). */
function eventFile(pr) {
  const dir = mkdtempSync(join(tmpdir(), "project-status-"));
  const file = join(dir, "event.json");
  writeFileSync(
    file,
    JSON.stringify({
      pull_request: {
        number: pr.number,
        body: pr.body ?? "",
        base: { ref: pr.base },
        head: { ref: pr.head ?? "feature" },
        merged: pr.merged,
      },
    }),
  );
  return file;
}

/** Runs main and returns its exit code and the lines it printed. */
async function runMain(argv, client) {
  const lines = [];
  const log = console.log;
  console.log = (...args) => lines.push(args.join(" "));
  try {
    return { code: await main(argv, client, {}), lines };
  } finally {
    console.log = log;
  }
}

const closedAs = (stateReason) => ({ state: "CLOSED", stateReason });
const onBoard = (number, status) => ({
  id: `item-${number}`,
  content: { type: "Issue", number },
  status,
  priority: "P1 high",
});

test("US-DEV-05 (#3192): a PR merged into dev moves an issue closed without a keyword by its close reason", async () => {
  const client = statusClient({
    board: [onBoard(1, "In Progress"), onBoard(4, "Todo"), onBoard(5, "In Progress")],
    closed: { 1: closedAs("COMPLETED"), 4: closedAs("COMPLETED"), 5: closedAs("DUPLICATE") },
  });
  const pr = { number: 40, body: "Closes #1", base: "dev", merged: true };
  const { code, lines } = await runMain(["event", eventFile(pr)], client);
  assert.equal(code, 0);
  assert.deepEqual(
    lines.filter((l) => l.startsWith("#")),
    ["#1: In Progress -> On dev", "#4: Todo -> On dev", "#5: In Progress -> Done"],
  );
});

test("US-DEV-05 (#3192): on a merged release PR a closed Todo issue ends in Done", async () => {
  const client = statusClient({
    board: [onBoard(3, "On dev"), onBoard(4, "Todo"), onBoard(5, "Done"), onBoard(6, "Todo")],
    closed: { 3: closedAs("COMPLETED"), 4: closedAs("COMPLETED"), 6: closedAs("NOT_PLANNED") },
  });
  const pr = { number: 20, body: "", base: "main", head: "dev", merged: true };
  const { code, lines } = await runMain(["event", eventFile(pr)], client);
  assert.equal(code, 0);
  assert.deepEqual(
    lines.filter((l) => l.startsWith("#")).sort(),
    ["#3: On dev -> Done", "#4: Todo -> Done", "#6: Todo -> Done"].sort(),
  );
});

test("US-DEV-05 (#3192): a closed PR without a merge moves a closed In Progress issue by its close reason too", async () => {
  const client = statusClient({
    board: [onBoard(9, "In Progress"), onBoard(10, "Todo")],
    closed: { 9: closedAs("NOT_PLANNED") },
    openIssues: [10],
  });
  const pr = { number: 21, body: "Closes #9", base: "dev", merged: false };
  const { code, lines } = await runMain(["event", eventFile(pr)], client);
  assert.equal(code, 0);
  assert.deepEqual(
    lines.filter((l) => l.startsWith("#")),
    ["#9: In Progress -> Done"],
  );
});

test("US-DEV-05 (#3192): status-check reports a closed issue in Todo or In Progress and an open On dev issue that no merged PR closes", async () => {
  const client = statusClient({
    board: [
      onBoard(20, "Todo"),
      onBoard(21, "In Progress"),
      onBoard(22, "On dev"),
      onBoard(23, "On dev"),
    ],
    openIssues: [22, 23],
    prs: [{ number: 50, body: "Closes #23", state: "MERGED", baseRefName: "dev" }],
  });
  const { code, lines } = await runMain(["check"], client);
  assert.equal(code, 1);
  assert.ok(lines.includes("#20: closed but Todo"));
  assert.ok(lines.includes("#21: closed but In Progress"));
  assert.ok(lines.includes("#22: open but On dev, and no merged PR closes it"));
  assert.ok(
    !lines.some((l) => /^#23:/.test(l)),
    "an On dev issue that a merged PR closes is not reported",
  );
});

test("US-DEV-05 (#3192): status-check reads every pull request, not a window of the newest ones (1472 at the time)", async () => {
  const client = statusClient({ board: [] });
  const run = client.run;
  const seen = [];
  client.run = async (cmd, args) => {
    seen.push(args.join(" "));
    return run(cmd, args);
  };
  assert.equal(await runMain(["check"], client).then((r) => r.code), 0);
  const list = seen.find((l) => l.startsWith("pr list --state all"));
  assert.ok(list, "status-check lists the pull requests");
  assert.ok(Number(list.split("--limit ")[1].split(" ")[0]) > 1472, list);
});
