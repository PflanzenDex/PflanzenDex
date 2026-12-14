// Tests for deploy/keycloak/realm/ (settings.mjs, job.mjs) against an in-memory admin API (no Keycloak, no network;
// US-QS-32, #2881). The realm file is the one source of the settings: the job applies it to the running realm, the
// smoke phase reads it back in check mode.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { realmJob } from "../../../../config/deploy/keycloak/realm/job.mjs";
import {
  attributeSame,
  reconcile,
  targetOf,
} from "../../../../config/deploy/keycloak/realm/settings.mjs";

const REALM_FILE = new URL(
  "../../../../config/deploy/keycloak/pflanzendex-realm.json",
  import.meta.url,
);
const WEB = "https://app.example.test";
const ENV = { WEB_BASE_URL: WEB };
const fileRealm = () => JSON.parse(readFileSync(REALM_FILE, "utf8"));
const clone = (value) => structuredClone(value);

// The user profile attributes of the file (the realm import sets them on a new realm).
const fileAttributes = (file) =>
  JSON.parse(
    file.components["org.keycloak.userprofile.UserProfileProvider"][0].config[
      "kc.user.profile.config"
    ][0],
  ).attributes;

// A realm as the previous deploy left it: other password policy, remembered sign-in, first and last name required
// with edit for users too, the old web origin (US-QS-32). Keycloak returns the same shape as the admin API does.
function server({ webClient = true } = {}) {
  const writes = [];
  const oldAttributes = fileAttributes(fileRealm()).map((a) =>
    ["firstName", "lastName"].includes(a.name)
      ? {
          ...a,
          required: { roles: ["user"] },
          permissions: { view: ["admin", "user"], edit: ["admin", "user"] },
        }
      : a,
  );
  const state = {
    realm: {
      realm: "pflanzendex",
      passwordPolicy: "length(8)",
      registrationEmailAsUsername: false,
      rememberMe: true,
      ssoSessionIdleTimeout: 1800,
      ssoSessionMaxLifespan: 36000,
    },
    events: {
      eventsEnabled: false,
      eventsExpiration: 86400,
      adminEventsEnabled: false,
      adminEventsDetailsEnabled: true,
    },
    profile: { attributes: oldAttributes, groups: [] },
    clients: [
      {
        id: "web",
        clientId: "pflanzendex-web",
        rootUrl: "https://old.example.test",
        baseUrl: "/",
        redirectUris: ["https://old.example.test/*"],
        webOrigins: ["https://old.example.test"],
        attributes: {
          "pkce.code.challenge.method": "S256",
          "post.logout.redirect.uris": "https://old.example.test/*",
          "keep.me": "yes",
        },
      },
      { id: "identity", clientId: "pflanzendex-identity", serviceAccountsEnabled: true },
      { id: "api", clientId: "pflanzendex-api", serviceAccountsEnabled: false },
      { id: "rm", clientId: "realm-management" },
    ],
    roles: { "sa-identity": { rm: [{ name: "manage-users" }] } },
  };
  if (!webClient) state.clients = state.clients.filter((c) => c.clientId !== "pflanzendex-web");
  const kc = {
    async get(path) {
      const [route, query = ""] = path.split("?");
      if (route === "") return clone(state.realm);
      if (route === "/events/config") return clone(state.events);
      if (route === "/users/profile") return clone(state.profile);
      if (route === "/clients") {
        const id = new URLSearchParams(query).get("clientId");
        return clone(state.clients.filter((c) => c.clientId === id));
      }
      const account = /^\/clients\/(\w+)\/service-account-user$/.exec(route);
      if (account) return { id: `sa-${account[1]}` };
      const roles = /^\/users\/([\w-]+)\/role-mappings\/clients\/(\w+)$/.exec(route);
      if (roles) return clone(state.roles[roles[1]]?.[roles[2]] ?? []);
      throw new Error(`fake admin API: GET ${path} is not modelled`);
    },
    async put(path, body) {
      writes.push(path);
      if (path === "") state.realm = { ...state.realm, ...clone(body) };
      else if (path === "/events/config") state.events = clone(body);
      else if (path === "/users/profile") state.profile = clone(body);
      else {
        const id = /^\/clients\/(\w+)$/.exec(path)?.[1];
        if (!id) throw new Error(`fake admin API: PUT ${path} is not modelled`);
        state.clients = state.clients.map((c) => (c.id === id ? clone(body) : c));
      }
    },
  };
  return { kc, state, writes };
}

const apply = (kc, file = fileRealm()) => realmJob({ mode: "apply", env: ENV, kc, file });
const check = (kc, file = fileRealm()) => realmJob({ mode: "check", env: ENV, kc, file });

test("US-QS-32, #2881: targetOf puts the web base URL into the web client's URLs and logout attribute", () => {
  const { webClient } = targetOf(fileRealm(), ENV);
  assert.equal(webClient.rootUrl, WEB);
  assert.deepEqual(webClient.redirectUris, [`${WEB}/*`]);
  assert.deepEqual(webClient.webOrigins, [WEB]);
  assert.equal(webClient.attributes["post.logout.redirect.uris"], `${WEB}/*`);
  assert.equal(webClient.attributes["pkce.code.challenge.method"], "S256");
});

test("US-QS-32, #2881: targetOf refuses to run without WEB_BASE_URL (P-10)", () => {
  assert.throws(() => targetOf(fileRealm(), {}), /WEB_BASE_URL is missing/);
});

test("US-QS-32, #2881: the realm file declares the sign-in, session, events and profile settings", () => {
  const target = targetOf(fileRealm(), ENV);
  assert.equal(
    target.realm.passwordPolicy,
    "length(12) and maxLength(128) and notUsername and notEmail",
  );
  assert.equal(target.realm.rememberMe, false);
  assert.equal(target.realm.registrationEmailAsUsername, true);
  assert.equal(target.events.eventsExpiration, 2592000);
  const firstName = target.profile.find((a) => a.name === "firstName");
  assert.equal("required" in firstName, false);
  assert.deepEqual(firstName.permissions.edit, ["admin"]);
});

test("US-QS-32, #2881: a profile attribute that Keycloak still marks required is not the declared state", () => {
  const want = {
    name: "firstName",
    validations: { length: { max: 255 } },
    permissions: { view: ["admin", "user"], edit: ["admin"] },
    multivalued: false,
  };
  assert.equal(attributeSame({ ...want, required: { roles: ["user"] } }, want), false);
  assert.equal(
    attributeSame(
      { ...want, permissions: { view: ["admin", "user"], edit: ["admin", "user"] } },
      want,
    ),
    false,
  );
  const { multivalued, ...noDefault } = want;
  assert.equal(multivalued, false);
  assert.equal(attributeSame(noDefault, want), true);
});

test("US-QS-32, #2881: the first run applies the file to the older realm, a second run changes nothing", async () => {
  const { kc, state, writes } = server();
  const first = await apply(kc);
  assert.match(first, /^realm settings: ready \(\d+ changes\)$/);
  assert.equal(
    state.realm.passwordPolicy,
    "length(12) and maxLength(128) and notUsername and notEmail",
  );
  assert.equal(state.realm.rememberMe, false);
  assert.equal(state.events.eventsExpiration, 2592000);
  assert.equal("required" in state.profile.attributes.find((a) => a.name === "lastName"), false);
  const web = state.clients.find((c) => c.clientId === "pflanzendex-web");
  assert.deepEqual(web.redirectUris, [`${WEB}/*`]);
  assert.equal(web.attributes["keep.me"], "yes", "attributes the file does not name stay");
  const count = writes.length;
  assert.equal(await apply(kc), "realm settings: ready (no change)");
  assert.equal(writes.length, count);
  assert.equal(await check(kc), "realm settings: as declared");
});

test("US-QS-32, #2881: the check names each setting that differs and writes nothing", async () => {
  const { kc, writes } = server();
  await assert.rejects(check(kc), (error) => {
    assert.match(error.message, /realm differs from pflanzendex-realm\.json: passwordPolicy/);
    assert.match(error.message, /events differs/);
    assert.match(error.message, /user profile differs/);
    assert.match(error.message, /client pflanzendex-web differs/);
    return true;
  });
  assert.deepEqual(writes, []);
});

test("US-QS-32, #2881: a web origin the file adds reaches the server, one it drops leaves it", async () => {
  const { kc, state } = server();
  await apply(kc);
  const file = fileRealm();
  const web = file.clients.find((c) => c.clientId === "pflanzendex-web");
  web.webOrigins.push("https://m.example.test");
  await assert.rejects(check(kc, file), /client pflanzendex-web differs/);
  await apply(kc, file);
  const origins = () => state.clients.find((c) => c.clientId === "pflanzendex-web").webOrigins;
  assert.deepEqual([...origins()].sort(), [WEB, "https://m.example.test"].sort());
  web.webOrigins = ["https://m.example.test"];
  await apply(kc, file);
  assert.deepEqual(origins(), ["https://m.example.test"]);
  assert.equal(await check(kc, file), "realm settings: as declared");
});

test("US-QS-32, #2881: an identity client holding manage-realm stops the job before it writes anything (#2765)", async () => {
  for (const mode of ["apply", "check"]) {
    const { kc, state, writes } = server();
    state.roles["sa-identity"].rm.push({ name: "manage-realm" });
    await assert.rejects(
      realmJob({ mode, env: ENV, kc, file: fileRealm() }),
      /pflanzendex-identity holds manage-realm/,
      `mode ${mode}`,
    );
    assert.deepEqual(writes, [], `mode ${mode} writes nothing`);
  }
});

test("US-QS-32, #2881: a realm without the web client fails with its cause", async () => {
  const { kc, writes } = server({ webClient: false });
  await assert.rejects(apply(kc), /client pflanzendex-web is missing/);
  assert.deepEqual(writes, []);
});

test("US-QS-32, #2881: reconcile in check mode reports problems and no changes", async () => {
  const { kc } = server();
  const { changes, problems } = await reconcile(kc, targetOf(fileRealm(), ENV), { write: false });
  assert.deepEqual(changes, []);
  assert.ok(problems.length >= 4);
});
