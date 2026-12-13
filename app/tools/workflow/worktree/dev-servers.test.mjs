// US-DEV-08 (issue 904): `make dev` uses the ports and the test database of its worktree
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  E2E_DEFAULT_PORTS,
  busyPorts,
  devPlan,
  e2ePorts,
  portFree,
  summaryLines,
  worktreePorts,
} from "./dev-servers.mjs";

const dir = mkdtempSync(join(tmpdir(), "pdx-dev-servers-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const WORKTREE_FILE = `PFLANZENDEX_TEST_DB_PORT=54700
PFLANZENDEX_TEST_DB_NAME=pflanzendex_chore_issue_904_9c33e3
PFLANZENDEX_DEV_API_PORT=55200
PFLANZENDEX_DEV_WEB_PORT=55700
`;

function writeWorktreeFile(text) {
  const file = join(dir, `.env.worktree-${Math.random().toString(36).slice(2)}`);
  writeFileSync(file, text);
  return file;
}

test("US-DEV-08: without .env.worktree the plan is the plain command of the main checkout", () => {
  const ports = worktreePorts(join(dir, "missing", ".env.worktree"));
  assert.equal(ports, undefined);
  const plan = devPlan(ports, {});
  assert.deepEqual(plan.args, [
    "-n",
    "api,web",
    "-c",
    "blue,green",
    "pnpm --filter @pflanzendex/api run dev",
    "pnpm --filter @pflanzendex/web run dev",
  ]);
  assert.deepEqual(plan.variables, {});
  assert.deepEqual(plan.kept, []);
  assert.equal(plan.listen, undefined);
});

test("US-DEV-08: a worktree .env.worktree gives both servers its ports and the worktree test database", () => {
  const ports = worktreePorts(writeWorktreeFile(WORKTREE_FILE));
  assert.deepEqual(ports, { api: 55200, web: 55700, db: 54700 });
  const plan = devPlan(ports, {});
  assert.deepEqual(plan.variables, {
    PORT: "55200",
    WEB_ORIGIN: "http://localhost:55700",
    VITE_API_URL: "http://localhost:55200",
    AI_RESOURCE_URL: "http://localhost:55200/mcp",
    DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:54700/pflanzendex_test",
  });
  assert.deepEqual(plan.listen, { api: 55200, web: 55700 });
  assert.ok(plan.args.includes("--kill-others-on-fail"));
  assert.equal(
    plan.args.at(-1),
    "pnpm --filter @pflanzendex/web run dev -- --port 55700 --strictPort",
  );
});

test("US-DEV-08: a variable already set in the environment wins over the worktree file", () => {
  const ports = worktreePorts(writeWorktreeFile(WORKTREE_FILE));
  const plan = devPlan(ports, { PORT: "4000", DATABASE_URL: "postgres://other/db" });
  assert.equal("PORT" in plan.variables, false);
  assert.equal("DATABASE_URL" in plan.variables, false);
  assert.deepEqual(plan.kept, ["PORT", "DATABASE_URL"]);
  // The API origin of the web app and the AI resource follow the port that the API really uses.
  assert.equal(plan.variables.VITE_API_URL, "http://localhost:4000");
  assert.equal(plan.variables.AI_RESOURCE_URL, "http://localhost:4000/mcp");
  assert.deepEqual(plan.listen, { api: 4000, web: 55700 });
  assert.deepEqual(summaryLines(plan), [
    "dev: worktree ports from .env.worktree: API 4000, web 55700",
    "dev: kept from the environment: PORT, DATABASE_URL",
  ]);
});

test("US-DEV-08: an empty environment variable counts as not set", () => {
  const plan = devPlan(worktreePorts(writeWorktreeFile(WORKTREE_FILE)), { PORT: "" });
  assert.equal(plan.variables.PORT, "55200");
  assert.deepEqual(plan.kept, []);
});

test("US-DEV-08: a .env.worktree without a port aborts instead of falling back to 3000", () => {
  const file = writeWorktreeFile(WORKTREE_FILE.replace(/PFLANZENDEX_DEV_API_PORT=.*\n/, ""));
  assert.throws(() => worktreePorts(file), /PFLANZENDEX_DEV_API_PORT is missing/);
});

test("US-DEV-08: the test database name is the one that make db-up creates for tests and make migrate", () => {
  const makefile = readFileSync(
    fileURLToPath(new URL("../../../../Makefile", import.meta.url)),
    "utf8",
  );
  assert.match(makefile, /POSTGRES_DB=pflanzendex_test\b/);
  const plan = devPlan({ api: 55200, web: 55700, db: 54700 }, {});
  assert.match(plan.variables.DATABASE_URL, /\/pflanzendex_test$/);
});

test("US-DEV-08: a port that another process listens on is reported busy", async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const busy = server.address().port;
  try {
    assert.equal(await portFree(busy), false);
    const free = await freePort();
    assert.equal(await portFree(free), true);
    assert.deepEqual(await busyPorts({ api: busy, web: free }), [`API ${busy}`]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// US-DEV-08 (issue 2390): the e2e ports of a Playwright run. The fixtures are `*.fixture` files: the secret env files are never read by hand.
const E2E_LINES = "PFLANZENDEX_E2E_API_PORT=56002\nPFLANZENDEX_E2E_WEB_PORT=56001\n";
const ABSENT = join(dir, "absent.fixture");

function fixtureFile(text) {
  const file = join(dir, `env-worktree-${Math.random().toString(36).slice(2)}.fixture`);
  writeFileSync(file, text);
  return file;
}

test("US-DEV-08: the e2e ports are E2E_WEB_PORT and E2E_API_PORT from the environment, before .env.worktree", () => {
  const ports = e2ePorts({ E2E_WEB_PORT: "57001", E2E_API_PORT: "57002" }, fixtureFile(E2E_LINES));
  assert.deepEqual(ports, { web: 57001, api: 57002 });
});

test("US-DEV-08: without the variables the e2e ports are the keys of this worktree's .env.worktree", () => {
  assert.deepEqual(e2ePorts({}, fixtureFile(E2E_LINES)), { web: 56001, api: 56002 });
});

test("US-DEV-08: an empty e2e variable counts as unset, and a set one wins for its own port only", () => {
  assert.deepEqual(e2ePorts({ E2E_WEB_PORT: "" }, fixtureFile(E2E_LINES)), {
    web: 56001,
    api: 56002,
  });
  assert.deepEqual(e2ePorts({ E2E_API_PORT: "57002" }, fixtureFile(E2E_LINES)), {
    web: 56001,
    api: 57002,
  });
});

test("US-DEV-08: a .env.worktree without the e2e keys throws with the writer command and never falls back to 5173 or 3000", () => {
  assert.throws(
    () => e2ePorts({}, fixtureFile(WORKTREE_FILE)),
    (error) =>
      /PFLANZENDEX_E2E_WEB_PORT is missing/.test(error.message) &&
      /node app\/tools\/workflow\/worktree\/worktree-env\.mjs <branch> > \.env\.worktree/.test(
        error.message,
      ),
  );
  assert.throws(
    () => e2ePorts({}, fixtureFile("PFLANZENDEX_E2E_WEB_PORT=56001\n")),
    /PFLANZENDEX_E2E_API_PORT is missing/,
  );
});

test("US-DEV-08: without .env.worktree and without the variables the e2e ports are the main checkout's 5173 and 3000", () => {
  assert.deepEqual(e2ePorts({}, ABSENT), { web: 5173, api: 3000 });
  assert.deepEqual(E2E_DEFAULT_PORTS, { web: 5173, api: 3000 });
});

test("US-DEV-08: an e2e variable that is not a port is refused by name", () => {
  assert.throws(
    () => e2ePorts({ E2E_API_PORT: "http" }, ABSENT),
    /E2E_API_PORT is not a port: http/,
  );
});

test("US-DEV-08: with no worktree file at all (null, as in CI) the file is not read and the ports are the defaults", () => {
  assert.deepEqual(e2ePorts({}, null), { web: 5173, api: 3000 });
  assert.deepEqual(e2ePorts({ E2E_WEB_PORT: "57001" }, null), { web: 57001, api: 3000 });
});

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
