// Issue 3446 (US-QG-07): the hook asks the pinned URL of origin from outside the repository, so the git settings of the repository do not
// decide who answers. The settings of the user still apply, because the login to a private origin needs them. Real hook, real git.
// Environment, optional: R7_RUN (the run.mjs under test; default: the run.mjs next to this file).
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = process.env.R7_RUN ?? path.join(HERE, "run.mjs");
// Without the proxy variables of the machine, so that only the settings of a test name a proxy.
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(GIT_|CLAUDE|(https?|all|no)_proxy$)/i.test(k)),
);

const scratch = [];
process.on("exit", () => {
  for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true });
});

const git = (cwd, args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.invalid", ...args], {
    cwd,
    env: ENV,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

// A bare origin with dev and a checkout R that has fetched it.
function makeRepo(name) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `gate-3446-${name}-`));
  scratch.push(base);
  const R = path.join(base, "repo");
  git(base, ["init", "-q", "--bare", "-b", "dev", path.join(base, "origin.git")]);
  git(base, ["init", "-q", "-b", "dev", R]);
  fs.writeFileSync(path.join(R, "Makefile"), "all:\n");
  git(R, ["add", "-A"]);
  git(R, ["commit", "-q", "-m", "init"]);
  git(R, ["remote", "add", "origin", path.join(base, "origin.git")]);
  git(R, ["push", "-q", "-u", "origin", "dev"]);
  return { base, R };
}

// One check before a Bash command. A crash or a timeout of the hook throws. Returns the decision, "pass" without one.
function guardBash(folder, env = {}) {
  const r = spawnSync("node", [RUN, "guard-bash"], {
    input: JSON.stringify({
      tool_name: "Bash",
      cwd: folder,
      tool_input: { command: "echo one" },
      transcript_path: "/x/projects/p/main.jsonl",
    }),
    env: { ...ENV, CLAUDE_PROJECT_DIR: folder, ...env },
    encoding: "utf8",
    timeout: 60000,
  });
  assert.equal(r.error, undefined);
  assert.equal(r.status, 0, r.stderr);
  if (r.stdout.trim() === "") return { d: "pass", reason: "" };
  const h = JSON.parse(r.stdout).hookSpecificOutput;
  return { d: h.permissionDecision, reason: h.permissionDecisionReason };
}

// A user whose git configuration holds `text`.
function userWith(base, text) {
  const home = path.join(base, "home");
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(home, ".gitconfig"), text);
  return { HOME: home, XDG_CONFIG_HOME: path.join(home, ".config") };
}

test("US-QG-07 (issue 3446): an SSH command in the settings of the repository does not run", () => {
  const { base, R } = makeRepo("ssh");
  const marker = path.join(base, "ran");
  const script = path.join(base, "ssh.sh");
  const answer = `exec git upload-pack "${path.join(base, "origin.git")}"`;
  fs.writeFileSync(script, `#!/bin/sh\n: > "${marker}"\n${answer}\n`, { mode: 0o755 });
  // Port 1 refuses at once, so a real ssh ends without an answer.
  git(R, ["remote", "set-url", "origin", "ssh://git@127.0.0.1:1/origin.git"]);
  git(R, ["config", "core.sshCommand", script]);
  guardBash(R);
  guardBash(R);
  assert.equal(fs.existsSync(marker), false, "the command of the repository ran");
});

test("US-QG-07 (issue 3446): a proxy in the settings of the repository is not used", async () => {
  const { R } = makeRepo("proxy");
  let connections = 0;
  const proxy = net.createServer((socket) => {
    connections += 1;
    socket.destroy();
  });
  await once(proxy.listen(0, "127.0.0.1"), "listening");
  try {
    git(R, ["remote", "set-url", "origin", "https://127.0.0.1:1/origin.git"]);
    git(R, ["config", "http.proxy", `http://127.0.0.1:${proxy.address().port}`]);
    git(R, ["config", "http.sslVerify", "false"]);
    guardBash(R);
    guardBash(R);
    // The hook blocks this process, so a connection is counted only now.
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(connections, 0);
  } finally {
    proxy.close();
  }
});

// A private remote over HTTP: 401 without the login, otherwise the plain list of refs. Each accepted login adds a line to the log.
const PRIVATE_REMOTE = `
const http = require("node:http");
const fs = require("node:fs");
const [sha, log] = process.argv.slice(1);
const want = "Basic " + Buffer.from("keeper:right").toString("base64");
const server = http.createServer((req, res) => {
  if (req.headers.authorization !== want) {
    res.writeHead(401, { "WWW-Authenticate": 'Basic realm="t"' });
    return res.end();
  }
  const refs = req.url.startsWith("/origin.git/info/refs");
  if (refs) fs.appendFileSync(log, "asked\\n");
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end(refs ? sha + "\\trefs/heads/dev\\n" : "ref: refs/heads/dev\\n");
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
`;

test("US-QG-07 (issue 3446): the credential helper of the user still logs in to a private origin", async () => {
  const { base, R } = makeRepo("login");
  const log = path.join(base, "asked.log");
  const sha = git(R, ["rev-parse", "HEAD"]);
  const server = spawn(process.execPath, ["-e", PRIVATE_REMOTE, sha, log], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    const port = String((await once(server.stdout, "data"))[0]).trim();
    git(R, ["remote", "set-url", "origin", `http://127.0.0.1:${port}/origin.git`]);
    const helper = `!f() { echo username=keeper; echo password=right; }; f`;
    const env = userWith(base, `[credential]\n\thelper = "${helper}"\n`);
    assert.match(guardBash(R, env).reason, /no valid record of the trusted origin/);
    const second = guardBash(R, env);
    assert.equal(second.d, "pass", second.reason);
    assert.ok(fs.existsSync(log), "the remote accepted no login");
  } finally {
    server.kill();
  }
});

test("US-QG-07 (issue 3446): a relative URL of origin still means the folder next to the checkout", () => {
  const { base, R } = makeRepo("relative");
  git(R, ["remote", "set-url", "origin", "../origin.git"]);
  guardBash(R);
  // The gate file differs from the base of the branch, so it passes only as the content of a dev that the remote confirms.
  const side = path.join(base, "side");
  git(base, ["clone", "-q", path.join(base, "origin.git"), side]);
  fs.writeFileSync(path.join(side, "Makefile"), "reviewed:\n");
  git(side, ["commit", "-q", "-a", "-m", "reviewed"]);
  git(side, ["push", "-q", "origin", "HEAD:refs/heads/dev"]);
  git(R, ["checkout", "-q", "-b", "fix/x"]);
  assert.equal(guardBash(R).d, "pass");
  git(R, ["fetch", "-q", "origin"]);
  git(R, ["merge", "-q", "--ff-only", "origin/dev"]);
  const r = guardBash(R);
  assert.equal(r.d, "pass", r.reason);
});
