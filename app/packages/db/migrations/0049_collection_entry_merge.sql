-- module: collection
-- US-VAR-03, DM-BES-03, US-BES-03 (issue 1344, owner decisions 2026-12-31): the plants and care profiles of a merged
-- cultivar entry move to the remaining one, for every keeper. This file holds what touches the tables of this module
-- (AB-14); `catalog_merge_entries` (0048) merges the entries first, in the same transaction.
-- - The owner role bypasses no row security (NOBYPASSRLS), so the move needs owner policies. They open the rows of the
--   two entries of a running merge only: the settings `app.merge_from` and `app.merge_into` are transaction-local and
--   cleared on every way out. The application role is never the owner, so they do not apply to it.
-- - No account id leaves the function: it returns counts.
-- Expand only (US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '1min';

create policy entry_merge on public.specimen for all to current_user
  using (public.is_reviewer() and species_id in (nullif(current_setting('app.merge_from', true), '')::uuid,
                                                 nullif(current_setting('app.merge_into', true), '')::uuid))
  with check (public.is_reviewer() and species_id in (nullif(current_setting('app.merge_from', true), '')::uuid,
                                                      nullif(current_setting('app.merge_into', true), '')::uuid));
create policy entry_merge on public.care_profile for all to current_user
  using (public.is_reviewer() and species_id in (nullif(current_setting('app.merge_from', true), '')::uuid,
                                                 nullif(current_setting('app.merge_into', true), '')::uuid))
  with check (public.is_reviewer() and species_id in (nullif(current_setting('app.merge_from', true), '')::uuid,
                                                      nullif(current_setting('app.merge_into', true), '')::uuid));

-- Moves each plant of the merged entry. The name follows the naming rule (DM-BES-03): the name of the remaining species,
-- with the marker. A plant keeps its marker while it stays unique. Where it cannot, or where a plant without a marker
-- meets another active plant of the remaining entry, it gets a new one: `p_marker`, then `p_marker 2`, and so on. The
-- plants of the remaining entry are never changed. An archived plant keeps its name unless its marker must change
-- (US-BES-07).
create function public.collection_move_specimens(p_from uuid, p_into uuid, p_marker text) returns void
    language plpgsql
    set search_path to 'public', 'pg_temp'
    as $$
declare
  s record;
  display text;
  unmarked_fits boolean;
  candidate text;
  attempt integer;
  suffix integer;
begin
  select coalesce(german_name, latin_name) into display from public.species where id = p_into;
  -- Plants without a marker first, so the one that may stay without one is decided before the others arrive.
  for s in select id, account_id, marker, status, name from public.specimen where species_id = p_from
            order by account_id, (marker is not null), created_at, id for update
  loop
    unmarked_fits := s.marker is null and (s.status = 'archived' or not exists (
      select from public.specimen o
       where o.account_id = s.account_id and o.species_id = p_into and o.status <> 'archived'));
    attempt := 0;
    loop
      attempt := attempt + 1;
      if unmarked_fits and attempt = 1 then
        candidate := null;
      else
        suffix := case when unmarked_fits then attempt - 1 else attempt end;
        candidate := case when suffix = 1 then coalesce(s.marker, p_marker)
                          else rtrim(left(coalesce(s.marker, p_marker), 36)) || ' ' || suffix end;
      end if;
      begin
        update public.specimen
           set species_id = p_into, marker = candidate,
               name = case when s.status = 'archived' and candidate is not distinct from s.marker then s.name
                           when candidate is null then display
                           else display || U&' \2013 ' || candidate end
         where id = s.id;
        exit;
      exception when unique_violation then
        -- The name or the marker is taken; after many tries the merge fails as a whole (all or nothing).
        if attempt >= 100 then
          raise;
        end if;
      end;
    end loop;
  end loop;
end
$$;
-- Only `collection_merge_entry` calls it, with the owner's rights; the application role cannot.
revoke all on function public.collection_move_specimens(uuid, uuid, text) from public;

-- Counts what moves (`p_apply` false, for the preview) or moves it (`p_apply` true, after the catalog merged the pair).
-- A keeper with a care profile for both entries keeps the one of the remaining entry; the other one stays stored.
create function public.collection_merge_entry(p_from uuid, p_into uuid, p_marker text, p_apply boolean)
    returns table(specimens bigint, care_profiles bigint)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  n_specimens bigint;
  n_profiles bigint;
begin
  if not public.is_reviewer() then
    raise exception 'Only operators or reviewers merge entries' using errcode = '42501';
  end if;
  if p_from = p_into or (p_apply and not exists (
       select from public.catalog_merge m where m.from_species_id = p_from and m.into_species_id = p_into)) then
    raise exception 'These entries are not merged' using errcode = '22023';
  end if;
  perform set_config('app.merge_from', p_from::text, true);
  perform set_config('app.merge_into', p_into::text, true);
  begin
    select count(*) into n_specimens from public.specimen where species_id = p_from;
    select count(*) into n_profiles from public.care_profile where species_id = p_from;
    if p_apply then
      perform public.collection_move_specimens(p_from, p_into, p_marker);
      update public.care_profile c set species_id = p_into
       where c.species_id = p_from and not exists (
         select from public.care_profile o where o.account_id = c.account_id and o.species_id = p_into);
    end if;
  exception when others then
    perform set_config('app.merge_from', '', true);
    perform set_config('app.merge_into', '', true);
    raise;
  end;
  perform set_config('app.merge_from', '', true);
  perform set_config('app.merge_into', '', true);
  return query select n_specimens, n_profiles;
end
$$;
revoke all on function public.collection_merge_entry(uuid, uuid, text, boolean) from public;
grant execute on function public.collection_merge_entry(uuid, uuid, text, boolean) to pflanzendex_app;
