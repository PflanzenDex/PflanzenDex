-- module: swap
-- US-SOZ-10 (issue 2999): the requester changes the counter-offer of a request while the giver has not answered it
-- (`requested`). `change_swap_counter()` writes both rows in one transaction. A change the giver can see records its
-- instant on both rows (`counter_changed_at`), and the giver's row is due for one notice of its own (`counter_notice`,
-- US-SOZ-12); a change the giver cannot see yet is silent. Expand only (US-DEV-07): both columns are nullable without a
-- default, so an old app version keeps working.
set lock_timeout = '5s';
set statement_timeout = '10min';

alter table public.swap add column if not exists counter_changed_at timestamptz;
alter table public.swap add column if not exists counter_notice text;

-- The outcomes of a notice of a changed counter-offer: as in migration 0021 for `visible_notice`, a held notice records
-- nothing (migration 0022).
-- Reason: this transaction already holds the lock on swap (add column above), and every row has NULL in the new column,
-- so the check scans nothing that is not yet valid.
-- squawk-ignore constraint-missing-not-valid
alter table public.swap add constraint swap_counter_notice_values
  check (counter_notice is null or counter_notice in ('delivered', 'in_app', 'failed'));

-- The requester's change of the counter-offer, as the caller's own request (`role = 'recipient'`). The rules of
-- `request_swap_visible()` (migration 0020) apply to the new counter-offer: a gift takes none, the specimen is the
-- requester's own and shared, and the giver's row shows the species name only when the species is approved (P-05, d-201).
-- A refusal writes nothing. A counter-offer that is stored already changes nothing and is reported as not changed.
create or replace function public.change_swap_counter(p_swap_id uuid, p_counter_specimen uuid, p_counter_text text)
    returns table(outcome text, changed boolean)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
#variable_conflict use_column
declare
  me uuid := current_account();
  mine text := nullif(current_setting('app.account_id', true), '');
  s public.swap;
  counter_species uuid;
  counter_approved boolean := false;
  counter_own text;
  counter_label text;
  stamp timestamptz;
begin
  if me is null then
    raise exception 'Changing a counter-offer needs an account' using errcode = '42501';
  end if;
  select * into s from public.swap where swap_id = p_swap_id and account_id = me;
  if not found then
    return query select 'not_found'::text, false;
    return;
  end if;
  -- An ended friendship cancels the request first, as `answer_swap()` does (migration 0023).
  if s.status in ('requested', 'accepted') and not public.friendship_holds(s.other_id) then
    perform public.set_swap_state(s.swap_id, s.other_id, 'canceled', null, 'friendship_ended', null);
    if s.status = 'accepted' then
      perform public.reopen_offer(case when s.role = 'giver' then me else s.other_id end, s.offer_id);
    end if;
    return query select 'friendship_ended'::text, false;
    return;
  end if;
  if s.role <> 'recipient' then
    return query select 'not_allowed'::text, false;
    return;
  end if;
  if s.status <> 'requested' then
    return query select 'counter_closed'::text, false;
    return;
  end if;
  if (p_counter_specimen is not null or p_counter_text is not null) and s.mode <> 'swap' then
    return query select 'counter_not_allowed'::text, false;
    return;
  end if;
  if p_counter_specimen is not null then
    select e.species_id into counter_species from public.specimen e
     where e.account_id = me and e.id = p_counter_specimen and e.status <> 'archived';
    if not found then
      return query select 'counter_unknown'::text, false;
      return;
    end if;
    if not exists (select from public.sharing where account_id = me and specimen_id = p_counter_specimen) then
      return query select 'counter_not_shared'::text, false;
      return;
    end if;
    -- The counter-offer is the display name of the specimen's species, no marker (d-201, d-200).
    select coalesce(sp.german_name, sp.latin_name), coalesce(sp.review_status in ('curated', 'reviewed'), false)
      into counter_own, counter_approved
      from public.species sp where sp.id = counter_species;
    counter_own := coalesce(counter_own, public.unknown_species_name());
    counter_label := case when counter_approved then counter_own else public.unknown_species_name() end;
  end if;
  -- The stored counter-offer is kept: the same specimen and the same text, and no proposal of the giver to replace.
  if not s.proposal and s.counter_specimen_id is not distinct from p_counter_specimen
     and s.counter_text is not distinct from p_counter_text then
    return query select 'ok'::text, false;
    return;
  end if;
  -- A change the giver cannot see yet (`visible_from` after the database clock) is silent: no instant, no notice.
  stamp := case when s.visible_from <= clock_timestamp() then date_trunc('milliseconds', clock_timestamp()) end;
  update public.swap
     set counter_specimen_id = p_counter_specimen,
         counter_name = counter_own,
         counter_text = p_counter_text,
         proposal = false,
         counter_changed_at = coalesce(stamp, counter_changed_at)
   where swap_id = s.swap_id and account_id = me and role = 'recipient';
  -- The giver's side, written as the giver (migration 0019 writes it the same way).
  perform set_config('app.account_id', s.other_id::text, true);
  update public.swap
     set counter_name = counter_label,
         counter_text = p_counter_text,
         proposal = false,
         counter_changed_at = coalesce(stamp, counter_changed_at),
         counter_notice = case when stamp is not null then null else counter_notice end
   where swap_id = s.swap_id and account_id = s.other_id and role = 'giver';
  perform set_config('app.account_id', coalesce(mine, ''), true);
  return query select 'ok'::text, true;
end
$$;
revoke all on function public.change_swap_counter(p_swap_id uuid, p_counter_specimen uuid, p_counter_text text) from public;
grant all on function public.change_swap_counter(p_swap_id uuid, p_counter_specimen uuid, p_counter_text text) to pflanzendex_app;

-- The worker's roster for the changed counter-offers: the giver rows that are visible, still requested and have a change
-- whose notice is not decided yet. Each account is set in turn, as `swap_notices_due()` does (migration 0021); only the
-- ids leave the function (P-05).
create or replace function public.swap_counter_notices_due(p_now timestamptz)
    returns table(account_id uuid, swap_id uuid)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
#variable_conflict use_column
declare
  one uuid;
  mine text := nullif(current_setting('app.account_id', true), '');
begin
  for one in select id from public.account order by id loop
    perform set_config('app.account_id', one::text, true);
    return query
      select s.account_id, s.swap_id
        from public.swap s
       where s.account_id = one
         and s.role = 'giver'
         and s.status = 'requested'
         and s.visible_from <= p_now
         and s.counter_changed_at is not null
         and s.counter_notice is null;
  end loop;
  perform set_config('app.account_id', coalesce(mine, ''), true);
end
$$;
revoke all on function public.swap_counter_notices_due(timestamptz) from public;
