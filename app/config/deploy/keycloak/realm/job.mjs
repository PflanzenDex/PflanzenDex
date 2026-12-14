// The realm settings job (US-QS-32, #2881): applies pflanzendex-realm.json to the running realm `pflanzendex`; the argument
// `check` only compares (the smoke phase reads the settings back). It runs as the one-shot service `keycloak-realm`
// (docker-compose.yml, profile `setup`), deploy.sh starts it after Keycloak is healthy, and an operator can run it with
// `docker compose run --rm keycloak-realm` (add `node /realm/job.mjs check` for the check). The image has this folder as
// /realm and the realm file as /pflanzendex-realm.json, so the relative paths below match the repo and the image.
// Env: KC_URL (default http://keycloak:8080), KC_ADMIN_USER, KC_ADMIN_PASSWORD (the setup user, never from the command line),
// WEB_BASE_URL (APP_URL). Prints names and counts only, never a secret. Exit 0 = applied or as declared, 1 = a difference,
// an identity client that holds manage-realm, or an error (P-10).
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { adminClient } from "../mcp/setup.mjs";
import { reconcile, targetOf } from "./settings.mjs";

const REALM_FILE = new URL("../pflanzendex-realm.json", import.meta.url);

/** Applies (mode "apply") or compares (mode "check") the realm settings; returns the message, throws on a problem. */
export async function realmJob({ mode = "apply", env, kc, file }) {
  const write = mode === "apply";
  const { changes, problems } = await reconcile(kc, targetOf(file, env), { write });
  if (problems.length) throw new Error(problems.join("; "));
  if (!write) return "realm settings: as declared";
  return changes.length
    ? `realm settings: ready (${changes.length} changes)`
    : "realm settings: ready (no change)";
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const mode = argv[0] ?? "apply";
  if (mode !== "apply" && mode !== "check")
    throw new Error(`unknown mode "${mode}" (apply or check)`);
  const baseUrl = (env.KC_URL || "http://keycloak:8080").replace(/\/$/, "");
  if (!env.KC_ADMIN_PASSWORD)
    throw new Error("KC_ADMIN_PASSWORD is missing (KEYCLOAK_ADMIN_PASSWORD in .env)");
  const kc = await adminClient({
    baseUrl,
    user: env.KC_ADMIN_USER || "admin",
    password: env.KC_ADMIN_PASSWORD,
  });
  const file = JSON.parse(fs.readFileSync(REALM_FILE, "utf8"));
  console.log(await realmJob({ mode, env, kc, file }));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`ERROR: realm settings failed: ${error.message}`);
    process.exitCode = 1;
  });
}
