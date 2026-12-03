// #203, #205: guards for the Keycloak realm export (development realm) and the PflanzenDex login theme
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dev = join(fileURLToPath(import.meta.url), "..", "..", "..", "config", "dev");
const realm = JSON.parse(readFileSync(join(dev, "keycloak", "pflanzendex-realm.json"), "utf8"));
const web = realm.clients.find((c) => c.clientId === "pflanzendex-web");
const deploy = JSON.parse(
  readFileSync(join(dev, "..", "deploy", "keycloak", "pflanzendex-realm.json"), "utf8"),
);
const DAY = 86400;
// Two places where the dev realm deliberately differs from the deploy realm (US-QS-32, FX-56; measured on Keycloak 26.8.1):
// 1. The dev realm keeps registrationEmailAsUsername off. With it on, Keycloak sets the user name to the e-mail address also for
//    the users of a realm import, so `test2` could no longer sign in with that name (the one-screen gate, the measure tools, the
//    lighthouse run and the demo seed do). The deploy realm has it on (owner decision Q-158).
// 2. The dev password policy has the length 10, the deploy policy 12 (the rules are the same). The dev accounts have the password
//    `testtest12`; under length(12) the import of the dev realm fails and Keycloak does not start.
// Both can be aligned when the dev accounts sign in with their e-mail address and a longer password.
/** The user profile of a realm file (a JSON text inside the realm JSON). */
const profileOf = (file) =>
  JSON.parse(
    file.components["org.keycloak.userprofile.UserProfileProvider"][0].config[
      "kc.user.profile.config"
    ][0],
  );

test("#203: access tokens live at most 5 minutes (the API verifies them locally, so this bounds the effect of sign-out on all devices)", () => {
  assert.ok(realm.accessTokenLifespan > 0 && realm.accessTokenLifespan <= 300);
  assert.equal(realm.revokeRefreshToken, true);
});

test("#205: the web client does not use the deprecated full scope", () => {
  assert.equal(web.fullScopeAllowed, false);
  assert.ok(
    web.protocolMappers.some((m) => m.name === "api-audience"),
    "the audience mapper keeps the API token valid",
  );
});

test("#205: the realm uses the PflanzenDex login theme and the theme ships a favicon", () => {
  assert.equal(realm.loginTheme, "pflanzendex");
  const theme = join(dev, "keycloak-theme", realm.loginTheme, "login");
  assert.ok(existsSync(join(theme, "theme.properties")));
  assert.ok(existsSync(join(theme, "resources", "img", "favicon.ico")));
  assert.match(
    readFileSync(join(theme, "resources", "img", "favicon.ico"))
      .subarray(0, 4)
      .toString("hex"),
    /^00000100$/,
    "valid ICO header",
  );
});

test("#202: the default dev port stays allowed (other ports are added by web-port.mjs)", () => {
  assert.ok(web.redirectUris.includes("http://localhost:5173/*"));
});

// Keycloak sets the user name of every user to the e-mail address while registrationEmailAsUsername is on, and also for the users
// of a realm import (checked in Keycloak 26.8.1: the imported `test` became `test@example.test`). The accounts of the seed and the
// gates sign in with the short user names `test`, `test2` and so on (e2e/support/display/one-screen/sign-in.ts), so the dev realm
// keeps its own user names until that sign-in helper types the e-mail address.
test("US-QS-32 · Q-158: the deployment realm signs up with the e-mail alone (it is the user name); the dev realm keeps the user names of its accounts", () => {
  assert.equal(deploy.registrationEmailAsUsername, true);
  assert.equal(realm.registrationEmailAsUsername, false);
  for (const [name, file] of [
    ["dev", realm],
    ["deploy", deploy],
  ]) {
    assert.equal(
      file.loginWithEmailAllowed,
      true,
      `${name} realm: an e-mail address is an accepted login`,
    );
    assert.equal(file.duplicateEmailsAllowed, false, `${name} realm: an e-mail names one account`);
  }
  assert.deepEqual(
    realm.users.map((u) => u.username),
    ["test", "test2", "test3"],
    "the dev accounts are imported with the user names the gates sign in with",
  );
});

test("US-QS-32 · Q-158 · F-0325: the user profile asks for the e-mail only: first and last name are neither required nor editable by the keeper, the e-mail stays required", () => {
  for (const [name, file] of [
    ["dev", realm],
    ["deploy", deploy],
  ]) {
    const attributes = Object.fromEntries(profileOf(file).attributes.map((a) => [a.name, a]));
    assert.deepEqual(attributes.email.required?.roles, ["user"], `${name}: the e-mail is required`);
    for (const key of ["firstName", "lastName"]) {
      assert.equal(attributes[key].required, undefined, `${name}: ${key} is not required`);
      assert.deepEqual(
        attributes[key].permissions.edit,
        ["admin"],
        `${name}: ${key} is not on the forms`,
      );
    }
  }
});

test('US-QS-32 · Q-157 · F-0319: both realms drop "Angemeldet bleiben" and keep the long session for everyone', () => {
  for (const [name, file] of [
    ["dev", realm],
    ["deploy", deploy],
  ]) {
    assert.equal(file.rememberMe, false, `${name} realm`);
    assert.ok(file.ssoSessionIdleTimeout >= 7 * DAY, `${name}: the idle limit is the long one`);
    assert.ok(file.ssoSessionMaxLifespan >= 30 * DAY, `${name}: the maximum is the long one`);
    // The limits for a kept sign-in would be dead settings while rememberMe is off.
    assert.equal(file.ssoSessionIdleTimeoutRememberMe, undefined, `${name} realm`);
    assert.equal(file.ssoSessionMaxLifespanRememberMe, undefined, `${name} realm`);
  }
});

// The dev accounts have the password `testtest12` (10 characters), and Keycloak refuses the import of a password that is shorter
// than the policy (checked in Keycloak 26.8.1: the start fails with invalidPasswordMinLengthMessage under length(12)). So the dev
// realm holds the rules of the deploy realm with its length of 10, until the dev password is longer.
test("US-QS-32 · F-0328 · E: the dev realm holds the rules of the deploy password policy (its length is 10), and the rule line of the password step takes its number from the realm", () => {
  const rules = (policy) => policy.replace(/length\(\d+\)/, "length(N)");
  assert.equal(rules(realm.passwordPolicy), rules(deploy.passwordPolicy));
  assert.equal(deploy.passwordPolicy, "length(12) and maxLength(128) and notUsername and notEmail");
  const messages = readFileSync(
    join(dev, "keycloak-theme", "pflanzendex", "login", "messages", "messages_de.properties"),
    "utf8",
  );
  const rule = messages.match(/^pdxPasswordRule=(.*)$/m)[1];
  for (const [file, length] of [
    [realm, 10],
    [deploy, 12],
  ]) {
    assert.equal(Number(file.passwordPolicy.match(/length\((\d+)\)/)[1]), length);
    assert.equal(
      rule.replace("{0}", String(length)),
      `Mindestens ${length} Zeichen, nicht deine E-Mail-Adresse.`,
      "the line the page shows for this policy",
    );
    assert.match(
      file.passwordPolicy,
      /notEmail/,
      "the line names the e-mail address because the policy refuses it",
    );
  }
  for (const user of realm.users) {
    assert.ok(
      user.credentials[0].value.length >= 10,
      "an imported password is not shorter than the dev length",
    );
  }
});

test('US-QS-32 · F-0385: the web client of both realms has a base URL, so the page "Konto aktualisiert" can link to the app', () => {
  for (const [name, file] of [
    ["dev", realm],
    ["deploy", deploy],
  ]) {
    const client = file.clients.find((c) => c.clientId === "pflanzendex-web");
    assert.equal(client.baseUrl, "/", `${name} realm: a path under the root URL`);
    assert.ok(client.rootUrl, `${name} realm has a root URL for it`);
  }
});

// US-ACC-05 (issue 2765): the sign-up page reads the registration mode from the API, not from a realm attribute. The API writes
// no realm setting, so the identity client needs no realm role beyond manage-users, and no realm file carries the attribute.
// The page takes the API address from the web client's base URL (F-0385 above), which both realms set.
test("US-ACC-05 · no realm file carries the pdxInvitationOnly attribute (the sign-up page asks the API)", () => {
  assert.equal(realm.attributes?.pdxInvitationOnly, undefined, "dev realm");
  assert.equal(deploy.attributes?.pdxInvitationOnly, undefined, "deploy realm");
});

test("US-DEV-01: the imported test users are dev-only (@example.test), enabled and verified", () => {
  const users = realm.users ?? [];
  assert.deepEqual(users.map((u) => u.username).sort(), ["test", "test2", "test3"]);
  for (const u of users) {
    assert.equal(u.email, `${u.username}@example.test`);
    assert.equal(u.enabled, true);
    assert.equal(u.emailVerified, true);
    assert.deepEqual(u.requiredActions ?? [], []);
    const [password] = u.credentials;
    assert.equal(password.type, "password");
    assert.equal(password.temporary, false);
    assert.ok(password.value.length >= 10, "meets the realm password policy length(10)");
  }
});

// US-QS-32 (F-0376): the realm selects the e-mail theme of the product. The deploy realm is imported on the first start only,
// so the setup step of deploy/keycloak/mcp sets the value on a running realm too (its test is in mcp-realm.test.mjs).
test("US-QS-32 · F-0376: the dev and the deploy realm select the e-mail theme pflanzendex, and the theme folder ships", () => {
  assert.equal(realm.emailTheme, "pflanzendex", "dev realm");
  assert.equal(deploy.emailTheme, "pflanzendex", "deploy realm");
  assert.ok(
    existsSync(join(dev, "keycloak-theme", realm.emailTheme, "email", "theme.properties")),
    "the e-mail theme folder exists",
  );
});
