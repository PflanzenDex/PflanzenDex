import {
  appError,
  defineOperation,
  failed,
  idField,
  integerField,
  ok,
  orNull,
  shape,
  type Result,
} from "../kernel";
import { isOperator, type AccessStore, type InvitationPage } from "./access";

/**
 * The time the screen offers to take a withdrawal back (Q-162, issue 2080): 8 seconds. The database compares it with its
 * own clock (`restore_invitation`), so the window does not depend on the clock of the server.
 */
export const INVITATION_UNDO_SECONDS = 8;

/** Paging of the invitation list (issue 1613): 20 per page by default, at most 100, no cap on the total. */
export const INVITATION_PAGE = { size: 20, max: 100 } as const;
const MAX_OFFSET = 1_000_000_000;

/** The answer of a withdrawal or a restore: the id and the state the code is in now. */
export interface InvitationState {
  readonly id: string;
  readonly status: "open" | "withdrawn";
}

const idSchema = shape({ id: idField("id") });

/**
 * The operator withdraws an open invitation code (Q-162, US-ACC-05): the code then answers like an unknown one, and the
 * screen offers to take the withdrawal back for `INVITATION_UNDO_SECONDS`. Redeemed, expired and withdrawn codes stay
 * as they are (`invitation.not_open`).
 */
export const invitationWithdraw = (deps: { access: AccessStore }) =>
  defineOperation({
    name: "invitation.withdraw",
    schema: idSchema,
    authorized: isOperator(deps.access),
    run: async ({ userId }, input) => {
      const outcome = await deps.access.withdrawInvitation(userId, input.id);
      if (outcome === "withdrawn")
        return ok<InvitationState>({ id: input.id, status: "withdrawn" });
      return failed(
        appError(outcome === "not_found" ? "invitation.not_found" : "invitation.not_open"),
      );
    },
  });

/**
 * The operator takes a withdrawal back within the undo time (Q-162, US-ACC-05). After it the withdrawal stays and the
 * code must be created again.
 */
export const invitationRestore = (deps: { access: AccessStore }) =>
  defineOperation({
    name: "invitation.restore",
    schema: idSchema,
    authorized: isOperator(deps.access),
    run: async ({ userId }, input) => {
      const outcome = await deps.access.restoreInvitation(
        userId,
        input.id,
        INVITATION_UNDO_SECONDS,
      );
      if (outcome === "restored") return ok<InvitationState>({ id: input.id, status: "open" });
      const code = {
        not_found: "invitation.not_found",
        not_withdrawn: "invitation.not_withdrawn",
        too_late: "invitation.undo_expired",
        not_open: "invitation.not_open",
      } as const;
      return failed(appError(code[outcome]));
    },
  });

const pageSchema = shape({
  offset: orNull(integerField("offset", { min: 0, max: MAX_OFFSET })),
  limit: orNull(integerField("limit", { min: 1, max: INVITATION_PAGE.max })),
});

/** What the operator's list shows: a page of the invitations and where it starts (the total is for the paging). */
export interface InvitationListPage extends InvitationPage {
  readonly offset: number;
  readonly limit: number;
}

/**
 * One page of the invitations, newest first (US-ACC-05, issue 1613). Read for the operator only; the page bounds are
 * checked here (`input.invalid`), so a page of 101 or a negative offset never reaches the database.
 */
export async function operatorInvitations(
  deps: { access: AccessStore },
  userId: string,
  input: unknown,
): Promise<Result<InvitationListPage>> {
  if (!(await isOperator(deps.access)({ userId }))) return failed(appError("access.denied"));
  const page = pageSchema(input ?? {});
  if (!page.ok) return page;
  const offset = page.value.offset ?? 0;
  const limit = page.value.limit ?? INVITATION_PAGE.size;
  const found = await deps.access.invitationsPage(userId, { offset, limit });
  return ok({ ...found, offset, limit });
}
