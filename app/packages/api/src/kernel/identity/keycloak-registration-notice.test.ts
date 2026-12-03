import { describe, expect, it } from "vitest";
import { registrationNoticeNotConfigured } from "@pflanzendex/core";
import type { IdentityAdminConfig } from "./identity-config";
import { keycloakRegistrationNotice, registrationNoticeFor } from "./keycloak-registration-notice";

// US-ACC-05 (issue 2077): the realm attribute `pdxInvitationOnly` at the sign-in service. The fake fetch answers; no real
// service is called. The attributes of the realm are read, merged and written back in full, because Keycloak removes an
// attribute that a realm update leaves out.
const SECRET = "s3cret-value-never-logged";
const config: IdentityAdminConfig = {
  adminUrl: "http://keycloak.test/admin/realms/pflanzendex",
  tokenUrl: "http://keycloak.test/realms/pflanzendex/protocol/openid-connect/token",
  clientId: "pflanzendex-identity",
  clientSecret: SECRET,
};

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
  signal: AbortSignal | undefined;
};

// Each answer is a factory: a Response body can be read once, and every token request gets its own answer.
type Answer = () => Response | Error;
const tokenOk: Answer = () =>
  new Response(JSON.stringify({ access_token: "service-token" }), { status: 200 });
const realmAnswer =
  (body: unknown, status = 200): Answer =>
  () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const noContent: Answer = () => new Response(null, { status: 204 });

/**
 * A fake of the realm: the token, the realm read and the realm update are chosen per test. Every call is recorded. The
 * adapter gets one token per admin call, as `adminRequest` does, so a publish sends two token requests.
 */
function fakeRealm(read: Answer, write: Answer = noContent, token: Answer = tokenOk) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string | URL, init?: RequestInit) => {
    const target = String(url);
    calls.push({
      url: target,
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: String(init?.body ?? ""),
      signal: init?.signal ?? undefined,
    });
    const answer = target === config.tokenUrl ? token : init?.method === "PUT" ? write : read;
    const made = answer();
    if (made instanceof Error) throw made;
    return made;
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

const logged = () => {
  const lines: string[] = [];
  return { lines, log: (line: string) => lines.push(line) };
};

describe("US-ACC-05 · the realm attribute of the registration mode at the sign-in service", () => {
  it("US-ACC-05 reads the realm with a service token, then writes the merged attributes with another token and answers published", async () => {
    const { calls, fetchFn } = fakeRealm(
      realmAnswer({ realm: "pflanzendex", attributes: { kept: "yes" } }),
    );
    const notice = keycloakRegistrationNotice(config, fetchFn);
    expect(await notice.publish(true)).toEqual({ ok: true, value: "published" });
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET", "POST", "PUT"]);
    expect(calls[0]).toMatchObject({ url: config.tokenUrl, method: "POST" });
    expect(calls[1]).toMatchObject({
      url: config.adminUrl,
      method: "GET",
      headers: { authorization: "Bearer service-token" },
    });
    expect(calls[3]).toMatchObject({
      url: config.adminUrl,
      method: "PUT",
      headers: { authorization: "Bearer service-token", "content-type": "application/json" },
    });
    expect(JSON.parse(calls[3]?.body ?? "{}")).toEqual({
      attributes: { kept: "yes", pdxInvitationOnly: "true" },
    });
  });

  it("US-ACC-05 the read and the write of one publish share one deadline of 10 seconds (the budget of one call)", async () => {
    const { calls, fetchFn } = fakeRealm(realmAnswer({ attributes: {} }));
    await keycloakRegistrationNotice(config, fetchFn).publish(true);
    expect(calls[1]?.signal).toBeDefined();
    expect(calls[3]?.signal).toBe(calls[1]?.signal);
  });

  it("US-ACC-05 the off switch is written as the string false, over a stored true", async () => {
    const { calls, fetchFn } = fakeRealm(
      realmAnswer({ attributes: { pdxInvitationOnly: "true" } }),
    );
    expect(await keycloakRegistrationNotice(config, fetchFn).publish(false)).toEqual({
      ok: true,
      value: "published",
    });
    expect(JSON.parse(calls[3]?.body ?? "{}")).toEqual({
      attributes: { pdxInvitationOnly: "false" },
    });
  });

  it("US-ACC-05 a realm without any attribute gets only the new one", async () => {
    const { calls, fetchFn } = fakeRealm(realmAnswer({ realm: "pflanzendex" }));
    await keycloakRegistrationNotice(config, fetchFn).publish(true);
    expect(JSON.parse(calls[3]?.body ?? "{}")).toEqual({
      attributes: { pdxInvitationOnly: "true" },
    });
  });

  it("US-ACC-05 an answer of 200 to the write counts as published, as 204 does", async () => {
    const { fetchFn } = fakeRealm(
      realmAnswer({ attributes: {} }),
      () => new Response("{}", { status: 200 }),
    );
    expect(await keycloakRegistrationNotice(config, fetchFn).publish(true)).toEqual({
      ok: true,
      value: "published",
    });
  });

  it("US-ACC-05 a refused realm read (401) is registration.notice_failed and nothing is written", async () => {
    const { calls, fetchFn } = fakeRealm(realmAnswer("denied", 401));
    const r = await keycloakRegistrationNotice(config, fetchFn).publish(true);
    expect(r.ok ? null : r.error.code).toBe("registration.notice_failed");
    expect(r.ok ? null : r.error.cause).toBeInstanceOf(Error);
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET"]);
  });

  it.each([403, 500])(
    "US-ACC-05 a refused realm update (%i) is registration.notice_failed (P-10)",
    async (status) => {
      const { fetchFn } = fakeRealm(
        realmAnswer({ attributes: {} }),
        () => new Response("denied", { status }),
      );
      const r = await keycloakRegistrationNotice(config, fetchFn).publish(true);
      expect(r.ok ? null : r.error.code).toBe("registration.notice_failed");
    },
  );

  it("US-ACC-05 a refused token is an error and no realm request is sent", async () => {
    const { calls, fetchFn } = fakeRealm(
      realmAnswer({}),
      noContent,
      () => new Response("bad", { status: 401 }),
    );
    const r = await keycloakRegistrationNotice(config, fetchFn).publish(true);
    expect(r.ok ? null : r.error.code).toBe("registration.notice_failed");
    expect(calls).toHaveLength(1);
  });

  it("US-ACC-05 an unreachable service is an error, not a published mode", async () => {
    const { fetchFn } = fakeRealm(() => new Error("connect ECONNREFUSED"));
    const r = await keycloakRegistrationNotice(config, fetchFn).publish(false);
    expect(r.ok ? null : r.error.code).toBe("registration.notice_failed");
  });

  it("US-ACC-05 a realm answer that is not JSON is an error, and its text is never logged", async () => {
    const { lines, log } = logged();
    const { fetchFn } = fakeRealm(realmAnswer("<html>secret-looking-body</html>", 200));
    const r = await keycloakRegistrationNotice(config, fetchFn, log).publish(true);
    expect(r.ok ? null : r.error.code).toBe("registration.notice_failed");
    expect(lines).toHaveLength(1);
    expect(lines.join("\n")).not.toContain("secret-looking-body");
  });

  it("US-ACC-05 a failure is logged once with its reason, and neither the secret nor the token reaches the log or the answer", async () => {
    const { lines, log } = logged();
    const { fetchFn } = fakeRealm(
      realmAnswer({ attributes: {} }),
      () => new Response("denied", { status: 403 }),
    );
    const r = await keycloakRegistrationNotice(config, fetchFn, log).publish(true);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("403");
    expect(lines.join("\n")).not.toContain(SECRET);
    expect(lines.join("\n")).not.toContain("service-token");
    expect(JSON.stringify(r)).not.toContain(SECRET);
    expect(JSON.stringify(r)).not.toContain("service-token");
  });

  it("US-ACC-05 without the identity settings the registration mode is the stub, and no request is sent", async () => {
    const { calls, fetchFn } = fakeRealm(realmAnswer({}));
    expect(registrationNoticeFor(null, fetchFn)).toBe(registrationNoticeNotConfigured);
    expect(await registrationNoticeFor(null, fetchFn).publish(true)).toEqual({
      ok: true,
      value: "not_configured",
    });
    expect(calls).toEqual([]);
  });

  it("US-ACC-05 with the identity settings the registration mode is the Keycloak adapter", async () => {
    const { calls, fetchFn } = fakeRealm(realmAnswer({ attributes: {} }));
    expect(await registrationNoticeFor(config, fetchFn).publish(true)).toEqual({
      ok: true,
      value: "published",
    });
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET", "POST", "PUT"]);
  });
});
