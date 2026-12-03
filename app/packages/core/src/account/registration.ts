import {
  appError,
  defineOperation,
  failed,
  ok,
  shape,
  textField,
  type ErrorDetail,
  type Result,
} from "../kernel";
import { isOperator, type AccessStore } from "./access";
import { normalizeInvitationCode } from "./invitation-code";

const flag = (field: string) => (value: unknown) =>
  typeof value === "boolean" ? value : ({ field, code: "input.invalid" } as ErrorDetail);

// The sign-in service keeps its own copy of the mode: the realm attribute the sign-up page reads (US-ACC-05, issue 2077).
// The port is an interface here (AB-1); its adapter lives in the api.

/**
 * Port of the sign-in service's copy of the registration mode (US-ACC-05, issue 2077). `published` when the service holds
 * the value; `not_configured` when this server is not set up for the service (the stub `registrationNoticeNotConfigured`).
 * A failure is an error result, and the stored mode stays as it is (P-10).
 */
export interface RegistrationNotice {
  publish(invitationOnly: boolean): Promise<Result<"published" | "not_configured">>;
}

/** The stub while the sign-in service is not configured on this server: nothing is published, and the answer says so. */
export const registrationNoticeNotConfigured: RegistrationNotice = {
  publish: async () => ok("not_configured"),
};

/**
 * The operator sets whether registration needs an invitation code (US-ACC-05, P-03). Existing accounts are not
 * affected, they sign in as before. Operator only; the database checks the role again. The mode is stored first, then
 * published to the sign-in service; a failed publish is `registration.notice_failed` and the stored mode stays. Repeating
 * the switch publishes it again.
 */
export const registrationSetMode = (deps: { access: AccessStore; notice?: RegistrationNotice }) =>
  defineOperation<{ invitationOnly: boolean }, { invitationOnly: boolean }>({
    name: "registration.set_mode",
    schema: shape({ invitationOnly: flag("invitationOnly") }),
    authorized: isOperator(deps.access),
    run: async ({ userId }, input) => {
      await deps.access.setInvitationOnly(userId, input.invitationOnly);
      const notice = deps.notice ?? registrationNoticeNotConfigured;
      const published = await notice.publish(input.invitationOnly);
      if (!published.ok) return failed(published.error);
      return ok({ invitationOnly: input.invitationOnly });
    },
  });

const subjectSchema = shape({ subject: textField("subject", { min: 1, max: 200 }) });

/**
 * Registers the verified subject of the sign-in service with an invitation code (US-ACC-05). There is no account yet,
 * so this is not an operation with a signed-in context and idempotency key; it is naturally repeatable: once the
 * account exists, a repeat returns `registered: false` and uses up no further code. Unknown, used, expired and
 * malformed codes all answer the same `invitation.invalid`, so the answer is no oracle for guessing codes.
 */
export const registerWithInvitation =
  (deps: { access: AccessStore }) =>
  async (input: { subject: unknown; code: unknown }): Promise<Result<{ registered: boolean }>> => {
    const subject = subjectSchema({ subject: input.subject });
    if (!subject.ok) return subject;
    const code = normalizeInvitationCode(input.code);
    if (code === null) return failed(appError("invitation.invalid"));
    const outcome = await deps.access.register(subject.value.subject, code);
    if (outcome === "invalid") return failed(appError("invitation.invalid"));
    return ok({ registered: outcome === "registered" });
  };
