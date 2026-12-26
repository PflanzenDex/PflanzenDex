// The saved start state of the CI Keycloak (US-QG-02, issue 3307). A fresh Keycloak builds itself and its tables and imports the
// realm, which is most of its start. `make auth-state` (workflow auth-state.yml) keeps the result of one start in a folder;
// `make auth-up` with KC_STATE_DIR puts it into the new container before the first start. The tables hold the admin account, so
// its password is part of the state: a random one of a throwaway container that only the loopback of a CI runner reaches.
// Without a complete state, or when Keycloak does not start from it, auth-up starts Keycloak without it, as before.
import { execFileSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isEntryPoint } from "../check/shared/entry-point.mjs";
import { adminPassword } from "./dev-env.mjs";

export const CONTAINER = "pflanzendex-keycloak";
const URL_BASE = "http://localhost:18081/realms";
// The built server and the tables: [file of the state, folder in the container, its parent that `docker cp` unpacks into].
const PARTS = [
  ["quarkus.tar", "/opt/keycloak/lib/quarkus", "/opt/keycloak/lib"],
  ["h2.tar", "/opt/keycloak/data/h2", "/opt/keycloak/data"],
];
const PASSWORD_FILE = "admin-password";
const START_LIMIT_S = 60;

/** `docker` with these arguments; `stdio` as in execFileSync. */
const runDocker = (args, stdio = "inherit") => execFileSync("docker", args, { stdio });

/** The state in `dir` as { dir, password }; undefined when there is no folder or a part of it is missing or empty. */
export function readState(dir) {
  if (!dir) return undefined;
  const filled = (name) => existsSync(join(dir, name)) && statSync(join(dir, name)).size > 0;
  if (![PASSWORD_FILE, ...PARTS.map(([file]) => file)].every(filled)) return undefined;
  const password = readFileSync(join(dir, PASSWORD_FILE), "utf8").trim();
  return /^[A-Za-z0-9]{16,}$/.test(password) ? { dir, password } : undefined;
}

/** Stops the running Keycloak, so that its tables are complete on disk, and writes the state to `dir`. */
export function saveState(dir, password, docker = runDocker) {
  mkdirSync(dir, { recursive: true });
  docker(["stop", "-t", "30", CONTAINER]);
  for (const [file, folder] of PARTS) {
    const fd = openSync(join(dir, file), "w");
    try {
      docker(["cp", "-a", `${CONTAINER}:${folder}`, "-"], ["ignore", fd, "inherit"]);
    } finally {
      closeSync(fd);
    }
  }
  writeFileSync(join(dir, PASSWORD_FILE), `${password}\n`, { mode: 0o600 });
}

/** Puts the state into the created, never started container. */
export function loadState(state, docker = runDocker) {
  for (const [file, , parent] of PARTS) {
    const fd = openSync(join(state.dir, file), "r");
    try {
      docker(["cp", "-a", "-", `${CONTAINER}:${parent}`], [fd, "inherit", "inherit"]);
    } finally {
      closeSync(fd);
    }
  }
}

function isRunning() {
  try {
    const args = ["inspect", "--format", "{{.State.Running}}", CONTAINER];
    return (
      execFileSync("docker", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim() === "true"
    );
  } catch {
    return false; // no such container
  }
}

/** True when the admin of the state can sign in and the realm answers. */
async function answers(password) {
  try {
    const realm = await fetch(`${URL_BASE}/pflanzendex/.well-known/openid-configuration`);
    if (!realm.ok) return false;
    const body = new URLSearchParams({
      grant_type: "password",
      client_id: "admin-cli",
      username: "admin",
      password,
    });
    return (
      await fetch(`${URL_BASE}/master/protocol/openid-connect/token`, { method: "POST", body })
    ).ok;
  } catch {
    return false; // not listening yet
  }
}

const PROBES = { isRunning, answers, pause: () => sleep(500), now: () => Date.now() };

/** Waits until Keycloak works with the state; false when its container ended or it did not answer in time. */
export async function startedFromState(password, probes = PROBES) {
  const end = probes.now() + START_LIMIT_S * 1000;
  while (probes.now() < end) {
    if (!probes.isRunning()) return false;
    if (await probes.answers(password)) return true;
    await probes.pause();
  }
  return false;
}

/**
 * Starts the stack from the state: creates the containers, fills Keycloak's, starts them. When a step fails or Keycloak does not
 * work with it, the container is removed and `up` runs without the state, which is the start of every checkout without one.
 * `compose` runs `docker compose` of the stack with the given arguments. Returns whether the state was used.
 */
export async function upFromState(state, compose, docker = runDocker, probes = PROBES) {
  const began = probes.now();
  try {
    compose(["create"]);
    loadState(state, docker);
    compose(["up", "-d"]);
    if (await startedFromState(state.password, probes)) {
      const seconds = Math.round((probes.now() - began) / 1000);
      console.error(`auth-up: Keycloak started from the saved state in ${seconds} s`);
      return true;
    }
    console.error("auth-up: Keycloak does not work with the saved state, starting without it");
  } catch (error) {
    console.error(`auth-up: the saved state failed (${error.message}), starting without it`);
  }
  docker(["rm", "-f", "-v", CONTAINER]);
  compose(["up", "-d"]);
  return false;
}

/** `auth-state.mjs save|check <dir>`: `check` fails unless the running Keycloak was started from a state and works with it. */
async function main([command, folder]) {
  if (!["save", "check"].includes(command) || !folder)
    throw new Error("usage: auth-state.mjs save|check <dir>");
  const dir = resolve(folder);
  if (command === "save") {
    saveState(dir, adminPassword(process.cwd(), {}));
    return;
  }
  const state = readState(dir);
  if (!state) throw new Error(`auth-state: ${dir} holds no complete state`);
  if (!(await startedFromState(state.password)))
    throw new Error("auth-state: Keycloak does not work with the state");
  const log = execFileSync("sh", ["-c", `docker logs ${CONTAINER} 2>&1`], { encoding: "utf8" });
  if (!/Realm 'pflanzendex' already exists/.test(log))
    throw new Error("auth-state: Keycloak imported the realm again, so it did not use the state");
  console.log("auth-state: Keycloak starts from the state and its admin can sign in");
}

if (isEntryPoint(import.meta.url)) await main(process.argv.slice(2));
