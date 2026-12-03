import {
  appError,
  failed,
  ok,
  registrationNoticeNotConfigured,
  type RegistrationNotice,
} from "@pflanzendex/core";
import { adminRequest, IDENTITY_BUDGET_MS } from "./admin-client";
import type { IdentityAdminConfig } from "./identity-config";

// The sign-in service's copy of the registration mode (US-ACC-05, issue 2077): the realm attribute `pdxInvitationOnly`, which
// the sign-up page reads. The realm is read, the attribute set in the attributes it holds, and the whole set written back:
// Keycloak removes every realm attribute that a realm update leaves out. The service client needs the realm role
// manage-realm of realm-management for this (no finer role covers a realm update). The attribute holds no secret.

/** The realm attribute the sign-up page reads (`realm.getAttribute` in register.ftl). */
const REGISTRATION_ATTRIBUTE = "pdxInvitationOnly";

const reason = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/**
 * `published` when the service answers 204 or 200 to the update. Every other answer, a refused token, an unreachable service
 * and a realm answer that is not JSON are `registration.notice_failed`; the reason goes to the log, never a secret, the token
 * or the body of the answer. Nothing is written when the read fails.
 */
export function keycloakRegistrationNotice(
  config: IdentityAdminConfig,
  fetchFn: typeof fetch = fetch,
  log: (line: string) => void = console.warn,
): RegistrationNotice {
  const fail = (cause: unknown) => {
    log(`Registration mode not published at the sign-in service: ${reason(cause)}.`);
    return failed(appError("registration.notice_failed", { cause }));
  };
  return {
    async publish(invitationOnly) {
      // The read and the write are two calls of one publish: they share one budget (IDENTITY_BUDGET_MS), like one call does.
      const deadline = AbortSignal.timeout(IDENTITY_BUDGET_MS);
      try {
        const read = await adminRequest(config, fetchFn, { method: "GET", path: "", deadline });
        if (read.status !== 200) return fail(new Error(`realm read answered ${read.status}`));
        const realm = (await read.json().catch(() => null)) as {
          attributes?: Record<string, string>;
        } | null;
        if (realm === null || typeof realm !== "object")
          return fail(new Error("realm answer is not JSON"));
        const attributes = {
          ...realm.attributes,
          [REGISTRATION_ATTRIBUTE]: String(invitationOnly),
        };
        const write = await adminRequest(config, fetchFn, {
          method: "PUT",
          path: "",
          body: { attributes },
          deadline,
        });
        if (write.status === 204 || write.status === 200) return ok("published");
        return fail(new Error(`realm update answered ${write.status}`));
      } catch (cause) {
        return fail(cause);
      }
    },
  };
}

/**
 * The registration notice the server composes: the sign-in service's realm attribute when the identity settings are set;
 * otherwise the stub `registrationNoticeNotConfigured`, which publishes nothing and answers so.
 */
export function registrationNoticeFor(
  config: IdentityAdminConfig | null,
  fetchFn?: typeof fetch,
  log?: (line: string) => void,
): RegistrationNotice {
  return config === null
    ? registrationNoticeNotConfigured
    : keycloakRegistrationNotice(config, fetchFn, log);
}
