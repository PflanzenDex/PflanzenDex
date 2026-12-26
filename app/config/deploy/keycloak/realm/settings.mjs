// The realm settings that the deploy keeps on the running realm `pflanzendex` (US-QS-32, #2881): the password policy, the
// sign-in and session settings, the events, the user profile, the web client, and the rule that the identity clients hold
// no manage-realm (#2765). The file pflanzendex-realm.json is the one source: the realm import sets it on a new realm,
// the job (job.mjs) on a running one, and its check mode reads it back after the deploy. Plain Node, no dependencies.
import { covers } from "../mcp/target-state.mjs";

const WEB_CLIENT_ID = "pflanzendex-web";
const IDENTITY_CLIENT_IDS = ["pflanzendex-identity", "pflanzendex-api"];
const REALM_KEYS = [
  "passwordPolicy",
  "registrationEmailAsUsername",
  "rememberMe",
  "ssoSessionIdleTimeout",
  "ssoSessionMaxLifespan",
];
const EVENT_KEYS = [
  "eventsEnabled",
  "eventsExpiration",
  "adminEventsEnabled",
  "adminEventsDetailsEnabled",
];
const PROFILE_PROVIDER = "org.keycloak.userprofile.UserProfileProvider";

const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object[key]]));

// A placeholder such as ${WEB_BASE_URL} takes the value from the environment of the job; a missing value stops the job.
function fill(value, env) {
  if (typeof value !== "string") return value;
  return value.replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (_, name) => {
    if (!env[name])
      throw new Error(`${name} is missing (the realm job needs it for pflanzendex-realm.json)`);
    return env[name];
  });
}

/** The declared state: the parts of the realm file the job applies, with the placeholders filled from `env`. */
export function targetOf(file, env) {
  const web = file.clients.find((client) => client.clientId === WEB_CLIENT_ID);
  const profile = JSON.parse(
    file.components[PROFILE_PROVIDER][0].config["kc.user.profile.config"][0],
  );
  const filled = (values) => values.map((value) => fill(value, env));
  return {
    realm: pick(file, REALM_KEYS),
    events: pick(file, EVENT_KEYS),
    profile: profile.attributes,
    webClient: {
      rootUrl: fill(web.rootUrl, env),
      baseUrl: web.baseUrl,
      redirectUris: filled(web.redirectUris),
      webOrigins: filled(web.webOrigins),
      attributes: Object.fromEntries(
        Object.entries(web.attributes).map(([key, value]) => [key, fill(value, env)]),
      ),
    },
  };
}

// The keys of `want` whose value on the server (`have`) differs: covers compares arrays as sets, objects as subsets.
const differing = (have, want) => Object.keys(want).filter((key) => !covers(have[key], want[key]));

/**
 * A profile attribute is in the declared state when it covers the declared one (Keycloak adds defaults such as
 * `multivalued`) and carries no `required` that the file does not declare: covers would not see a stray `required`.
 */
export function attributeSame(have, want) {
  if (!have) return false;
  if (!covers({ multivalued: false, ...have }, want)) return false;
  return "required" in want || !("required" in have);
}

// The declared attribute replaces the server's one; `required` goes unless the file declares it (US-QS-32).
function attributeWith(have, want) {
  const merged = { ...have, ...want };
  if (!("required" in want)) delete merged.required;
  return merged;
}

function profileWith(profile, wanted) {
  const attributes = profile.attributes.map((have) => {
    const want = wanted.find((w) => w.name === have.name);
    return want ? attributeWith(have, want) : have;
  });
  const missing = wanted.filter(
    (want) => !profile.attributes.some((have) => have.name === want.name),
  );
  return { ...profile, attributes: [...attributes, ...missing] };
}

// The web client takes the declared URLs and origins exactly; its other attributes stay as they are.
const clientWith = (client, want) => ({
  ...client,
  ...want,
  attributes: { ...client.attributes, ...want.attributes },
});

// The identity clients (the account deletion, #2765; the API) must not hold manage-realm: the job stops before it writes.
// Direct role mappings only; a composite that carries manage-realm is not seen here.
async function identityProblems(kc) {
  const problems = [];
  let realmManagement;
  for (const clientId of IDENTITY_CLIENT_IDS) {
    const [client] = await kc.get(`/clients?clientId=${clientId}`);
    if (!client?.serviceAccountsEnabled) continue;
    realmManagement ??= (await kc.get("/clients?clientId=realm-management"))[0];
    const user = await kc.get(`/clients/${client.id}/service-account-user`);
    const roles = await kc.get(`/users/${user.id}/role-mappings/clients/${realmManagement.id}`);
    if (roles.some((role) => role.name === "manage-realm")) {
      problems.push(
        `${clientId} holds manage-realm (realm-management); remove the role before the deploy (issue 2765)`,
      );
    }
  }
  return problems;
}

/**
 * Compares the realm with the target and, with `write`, applies the difference. Returns the changes made and the problems
 * found. Without `write`, every difference is a problem. The identity check and a missing web client are problems in both
 * modes, and then nothing is written (P-10).
 */
export async function reconcile(kc, target, { write }) {
  const problems = await identityProblems(kc);
  const [client] = await kc.get(`/clients?clientId=${WEB_CLIENT_ID}`);
  if (!client) problems.push(`client ${WEB_CLIENT_ID} is missing (the realm import creates it)`);
  if (problems.length) return { changes: [], problems };

  const changes = [];
  const sync = async (what, keys, put) => {
    if (keys.length === 0) return;
    if (!write) {
      problems.push(`${what} differs from pflanzendex-realm.json: ${keys.join(", ")}`);
      return;
    }
    await put();
    changes.push(`${what}: ${keys.join(", ")}`);
  };

  const realm = await kc.get("");
  await sync("realm", differing(realm, target.realm), () => kc.put("", target.realm));

  const events = await kc.get("/events/config");
  await sync("events", differing(events, target.events), () =>
    kc.put("/events/config", { ...events, ...target.events }),
  );

  const profile = await kc.get("/users/profile");
  const profileKeys = target.profile
    .filter(
      (want) =>
        !attributeSame(
          profile.attributes.find((have) => have.name === want.name),
          want,
        ),
    )
    .map((want) => want.name);
  await sync("user profile", profileKeys, () =>
    kc.put("/users/profile", profileWith(profile, target.profile)),
  );

  await sync(`client ${WEB_CLIENT_ID}`, differing(client, target.webClient), () =>
    kc.put(`/clients/${client.id}`, clientWith(client, target.webClient)),
  );
  return { changes, problems };
}
