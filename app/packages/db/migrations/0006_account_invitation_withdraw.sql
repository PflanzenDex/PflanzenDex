-- module: account
-- US-ACC-05, owner decision Q-162 (issue 2080): an open invitation code can be withdrawn; a withdrawal can be taken back
-- within the undo time the core passes in (8 s), and a withdrawn code answers like an unknown one. Invitations are paged
-- without the old 100-row cap (issue 1613), and the monthly operator cost can be removed and put back (issue 2066).
-- Expand only (US-DEV-07): one nullable column and new functions. The previous app version keeps using
-- `list_invitations()`, `operator_cost()` and `set_operator_cost()`; `redeem_invitation` gains one condition.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- column invitation.withdrawn_at (null for every invitation before this migration)
alter table public.invitation add column withdrawn_at timestamp with time zone;
-- reason: the column is new and holds no value yet, and the invitation table is small (one row per code the operator
-- created); the check scan is short, and `not valid` with a later `validate constraint` in a separate file would cost a second migration
-- squawk-ignore constraint-missing-not-valid
alter table public.invitation add constraint invitation_withdrawn_check
  check (withdrawn_at is null or redeemed_at is null);

-- function withdraw_invitation: 'withdrawn', or 'not_found' / 'not_open' (redeemed, expired or already withdrawn)
CREATE FUNCTION public.withdraw_invitation(p_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  i public.invitation%rowtype;
begin
  if not is_operator() then
    raise exception 'Only the operator withdraws invitations' using errcode = '42501';
  end if;
  select * into i from public.invitation where id = p_id for update;
  if not found then
    return 'not_found';
  end if;
  if i.redeemed_at is not null or i.withdrawn_at is not null or i.expires_at <= now() then
    return 'not_open';
  end if;
  update public.invitation set withdrawn_at = now() where id = p_id;
  return 'withdrawn';
end
$$;
REVOKE ALL ON FUNCTION public.withdraw_invitation(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.withdraw_invitation(p_id uuid) TO pflanzendex_app;

-- function restore_invitation: takes the withdrawal back only within p_within_seconds of it (database clock)
CREATE FUNCTION public.restore_invitation(p_id uuid, p_within_seconds integer) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  i public.invitation%rowtype;
begin
  if not is_operator() then
    raise exception 'Only the operator restores invitations' using errcode = '42501';
  end if;
  select * into i from public.invitation where id = p_id for update;
  if not found then
    return 'not_found';
  end if;
  if i.withdrawn_at is null then
    return 'not_withdrawn';
  end if;
  if i.withdrawn_at < now() - make_interval(secs => p_within_seconds) then
    return 'too_late';
  end if;
  if i.redeemed_at is not null or i.expires_at <= now() then
    return 'not_open';
  end if;
  update public.invitation set withdrawn_at = null where id = p_id;
  return 'restored';
end
$$;
REVOKE ALL ON FUNCTION public.restore_invitation(p_id uuid, p_within_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.restore_invitation(p_id uuid, p_within_seconds integer) TO pflanzendex_app;

-- function list_invitations_page: one page, newest first, no cap; the page bounds are checked here as well
CREATE FUNCTION public.list_invitations_page(p_offset integer, p_limit integer) RETURNS TABLE(id uuid, created_at timestamp with time zone, expires_at timestamp with time zone, redeemed_at timestamp with time zone, withdrawn_at timestamp with time zone, status text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not is_operator() then
    raise exception 'Only the operator sees the invitations' using errcode = '42501';
  end if;
  if p_offset < 0 or p_limit < 1 or p_limit > 100 then
    raise exception 'Invitation page out of range' using errcode = '22023';
  end if;
  return query
    select i.id, i.created_at, i.expires_at, i.redeemed_at, i.withdrawn_at,
           case when i.redeemed_at is not null then 'redeemed'
                when i.withdrawn_at is not null then 'withdrawn'
                when i.expires_at <= now() then 'expired' else 'open' end
      from public.invitation i order by i.created_at desc, i.id
      offset p_offset limit p_limit;
end
$$;
REVOKE ALL ON FUNCTION public.list_invitations_page(p_offset integer, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_invitations_page(p_offset integer, p_limit integer) TO pflanzendex_app;

-- function invitation_total: the number of all invitations, for the paging
CREATE FUNCTION public.invitation_total() RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if not is_operator() then
    raise exception 'Only the operator sees the invitations' using errcode = '42501';
  end if;
  return (select count(*) from public.invitation);
end
$$;
REVOKE ALL ON FUNCTION public.invitation_total() FROM PUBLIC;
GRANT ALL ON FUNCTION public.invitation_total() TO pflanzendex_app;

-- function clear_operator_cost: returns the figure it removed (nulls when none was entered), so the undo can put it back
CREATE FUNCTION public.clear_operator_cost() RETURNS TABLE(amount_cents bigint, currency text, month date)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
begin
  if not is_operator() then
    raise exception 'Only the operator removes the operating cost' using errcode = '42501';
  end if;
  return query select c.amount_cents, c.currency, c.month from public.operator_cost c;
  update public.operator_cost
     set amount_cents = null, currency = null, month = null, updated_at = now();
end
$$;
REVOKE ALL ON FUNCTION public.clear_operator_cost() FROM PUBLIC;
GRANT ALL ON FUNCTION public.clear_operator_cost() TO pflanzendex_app;

-- function redeem_invitation: a withdrawn code is refused like an unknown one (Q-162)
CREATE OR REPLACE FUNCTION public.redeem_invitation(p_code text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if nullif(current_setting('app.subject', true), '') is null then
    raise exception 'Redeeming needs a verified subject' using errcode = '42501';
  end if;
  update public.invitation set redeemed_at = now()
   where code_hash = sha256(convert_to(p_code, 'UTF8')) and redeemed_at is null
     and withdrawn_at is null and expires_at > now();
  return found;
end
$$;
