import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool } from "./kernel/index.ts";

// #907, QG-D1, P-04: every `security definer` function is audited for the superuser-owner assumption (a function that
// trusts row security to scope its reads does not run under row security when the table owner is a superuser or has
// BYPASSRLS). The register below is the audit; `docs/guides/reference/security-definer-audit.md` explains it.
//   scoped    every read and write names its account (or is bound to the caller by `current_account()`)
//   gated     global on purpose, behind an explicit operator or reviewer check, or an aggregate that exposes no rows
//   id-bound  an update by the unique id of a row the caller already proved to be theirs; same rows with any owner
//   fixed     relied on row security once, now names the account (migration in the note)
//   open      still relies on row security: leaks or corrupts other accounts' rows under a superuser owner
// A new `security definer` function fails the first test until it is audited and entered here.
type Status = "scoped" | "gated" | "id-bound" | "fixed" | "open";
const REGISTER: Record<string, readonly [Status, string]> = {
  roles_of_account: ["scoped", "own roles"],
  is_reviewer: ["scoped", "own role row"],
  is_operator: ["scoped", "own role row"],
  species_status: ["scoped", "catalog status or own case"],
  species_own: ["scoped", "own review case"],
  species_is_merged: ["scoped", "own review case"],
  species_review_copy: [
    "id-bound",
    "review case of the species being inserted, by its object id (NFR-12)",
  ],
  review_case_species_sync: [
    "id-bound",
    "species row of the changed review case, by its object id (NFR-12)",
  ],
  is_open_proposal: ["gated", "reviewers read all open proposals"],
  lock_species_for_merge: ["gated", "reviewer lock"],
  take_back_approval: [
    "gated",
    "operator check in the function; counts other keepers' references of one species through the owner-only policies take_back_count, scoped by the transaction setting app.take_back_species (aggregate, no rows leave it; migrations 0011 and 0012)",
  ],
  catalog_merge_entries: [
    "gated",
    "reviewer check in the function; writes catalog rows of the two cultivar entries of one merge, and their review cases and corrections through owner policies that require is_reviewer() (migration 0048)",
  ],
  collection_merge_entry: [
    "gated",
    "reviewer; the owner-only policies entry_merge open the plants and care profiles of the two entries of one merge, scoped by the transaction settings app.merge_from and app.merge_into; returns nothing (policies of migration 0049, function of 0052)",
  ],
  wishlist_merge_entry: [
    "gated",
    "reviewer; the owner-only policies entry_merge open only the wishes and postponements that name one of the two entries, scoped by app.merge_wish_keys; returns nothing (policies of migration 0050, function of 0053)",
  ],
  ai_merge_entry: [
    "gated",
    "reviewer, after a recorded merge; the owner-only policy entry_merge opens only open or expired drafts that hold a term of the merge, scoped by app.merge_terms; returns nothing (migration 0051)",
  ],
  catalog_repropose: [
    "gated",
    "the caller's own rejected species only: the function checks the case owner against current_account() and the status, then moves the case back, in place, and writes the history row; the owner-only policies repropose_species and repropose_names are scoped by the transaction setting app.repropose (migration 0013); migrations 0014 and 0060 replace the function and keep the trade names of the entry with their sources (US-VAR-01)",
  ],
  review_move_trade_names: [
    "gated",
    "reviewer check in the function; moves the trade names of one merged proposal to its target, scoped by the transaction settings app.trade_from and app.trade_into and by the merged_into of the case, through the owner-only policy trade_move that requires is_reviewer() (migration 0061)",
  ],
  catalog_link_parent: [
    "gated",
    "reviewer check in the function; sets the parent species of the cultivar behind one review case, found by its id, and reads only catalog rows with an explicit status (migration 0043)",
  ],
  invitation_required: ["gated", "one global setting row"],
  set_invitation_only: ["gated", "operator"],
  create_invitation: ["scoped", "operator, created_by is the caller"],
  redeem_invitation: ["gated", "lookup by code hash"],
  operator_overview: ["gated", "operator, counts only"],
  list_invitations: ["gated", "operator"],
  list_invitations_page: ["gated", "operator, one page with checked bounds"],
  invitation_total: ["gated", "operator, count only"],
  withdraw_invitation: ["gated", "operator, invitation by its id"],
  restore_invitation: ["gated", "operator, invitation by its id"],
  set_operator_cost: ["gated", "operator"],
  operator_cost: ["gated", "operator"],
  clear_operator_cost: ["gated", "operator, the one cost row"],
  operator_introduction: ["gated", "operator, aggregate above a threshold"],
  create_friend_code: ["scoped", "created_by is the caller"],
  request_friendship: ["scoped", "friend_code by hash, friendship rows by explicit account"],
  answer_friendship: ["scoped", "friendship rows by explicit account"],
  withdraw_friendship: ["scoped", "friendship rows by explicit account"],
  end_friendship: ["scoped", "friendship rows by explicit account"],
  friendship_holds: ["scoped", "friendship rows by explicit account"],
  friend_shares: ["fixed", "chain 0090, now in the baseline"],
  friend_shares_since: ["fixed", "chain 0090, now in the baseline"],
  friend_equipment: ["fixed", "chain 0091, now in the baseline"],
  friend_offers: ["fixed", "chain 0089, now in the baseline"],
  request_swap: ["fixed", "chain 0089, now in the baseline"],
  request_swap_visible: ["scoped", "migration 0019, bound to current_account() like request_swap"],
  undo_swap_request: [
    "scoped",
    "migration 0019, names the account of both sides in every read and write",
  ],
  friend_wants: ["scoped", "wish of the friend by explicit account"],
  set_swap_state: ["fixed", "chain 0092, now in the baseline"],
  reopen_offer: ["fixed", "chain 0092, now in the baseline"],
  answer_swap: ["id-bound", "own swap row; offer id taken from it"],
  cancel_orphaned_swaps: ["scoped", "own swap rows"],
  cancel_swaps_for_offer: ["scoped", "own swap rows"],
  cancel_swaps_of_deleted_account: ["scoped", "own swap rows"],
  confirm_handover: ["fixed", "chain 0092, now in the baseline"],
  finish_handover: ["fixed", "chain 0092, now in the baseline"],
  reminder_accounts: ["gated", "worker only, id and time zone of accounts with a zone"],
  swap_notices_due: [
    "gated",
    "worker only, ids of giver rows whose swap notice is due, nothing else",
  ],
  change_swap_counter: ["id-bound", "own request row; the giver's side is written by its swap id"],
  swap_counter_notices_due: [
    "gated",
    "worker only, ids of giver rows whose counter-offer notice is due, nothing else",
  ],
  features_of_account: ["scoped", "own switches"],
  rarity_participants: ["gated", "ids of accounts that consented, nothing else"],
  active_species_of: ["fixed", "chain 0093, now in the baseline"],
  erase_catalog_contributions: [
    "scoped",
    "own cases, specimens and profiles; own corrections and the provenance rows that carry their reason (0037)",
  ],
  erase_account: ["scoped", "own account"],
  deletion_deadline_rows: [
    "gated",
    "worker only (owner role): open deletions for the deadline check, no account id",
  ],
  operator_deletion_queue: ["gated", "operator, open deletions without account id"],
  operator_mark_identity_removed: [
    "gated",
    "operator, closes one identity removal of the deletion log",
  ],
  accept_catalog_correction: ["gated", "reviewer"],
  reject_catalog_correction: ["gated", "reviewer"],
  revert_catalog_field: ["gated", "reviewer"],
  open_correction_id: ["gated", "open corrections of a published species, id only"],
  open_trade_correction_id: ["gated", "open trade-name proposal of a published species, id only"],
  open_trade_name_duplicates: [
    "gated",
    "reviewer check in the function; ids and Latin names of other approved entries that hold the name of an open trade-name proposal (migration 0058)",
  ],
  open_catalog_corrections: ["gated", "reviewer"],
  catalog_correction_vote_guard: ["scoped", "votes of new.account_id"],
  vote_catalog_correction: ["scoped", "own vote"],
  catalog_correction_vote_counts: ["gated", "aggregate counts of open corrections"],
  open_species_corrections: [
    "gated",
    "open corrections of a published species, counts and own vote",
  ],
  withdraw_catalog_correction: ["scoped", "own correction"],
};
// The functions that still rely on row security. Must stay empty: fix a new finding in a migration and register it as
// fixed (with a test that runs in the superuser-owner database).
const OPEN: string[] = [];

let pool: Pool;
beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("QG-D1 #907 the register of security definer functions", () => {
  it("QG-D1 every security definer function in the schema is in the register, and nothing else is", async () => {
    const r = await pool.query<{ name: string }>(
      "select proname as name from pg_proc where prosecdef and pronamespace = 'public'::regnamespace order by 1",
    );
    expect(r.rows.map((x) => x.name)).toEqual(Object.keys(REGISTER).sort());
  });

  it("QG-D1 no function relies on row security for its scope", () => {
    const open = Object.entries(REGISTER)
      .filter(([, [status]]) => status === "open")
      .map(([name]) => name)
      .sort();
    expect(open).toEqual(OPEN);
  });
});
