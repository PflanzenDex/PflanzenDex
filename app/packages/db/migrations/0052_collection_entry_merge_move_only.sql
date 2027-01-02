-- module: collection
-- US-VAR-03, DM-BES-03 (issue 1344, security review 2026-12-31, P-05): the merge answers nothing about keepers. A number
-- of plants or care profiles of a pair can point at one keeper, so `collection_merge_entry` of 0049 (which counted, for a
-- preview and after the move) gives way to one that only moves. The function of 0049 is not on `dev`, so no released app
-- calls it (expand/contract, US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The function of 0049 has not left this branch: no released app calls it.
-- squawk-ignore ban-drop-function
drop function public.collection_merge_entry(uuid, uuid, text, boolean);

-- Moves what of this module hangs on the merged entry, after the catalog merged the pair. A keeper with a care profile
-- for both entries keeps the one of the remaining entry; the other one stays stored.
create function public.collection_merge_entry(p_from uuid, p_into uuid, p_marker text) returns void
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
begin
  if not public.is_reviewer() then
    raise exception 'Only operators or reviewers merge entries' using errcode = '42501';
  end if;
  if not exists (select from public.catalog_merge m where m.from_species_id = p_from and m.into_species_id = p_into) then
    raise exception 'These entries are not merged' using errcode = '22023';
  end if;
  perform set_config('app.merge_from', p_from::text, true);
  perform set_config('app.merge_into', p_into::text, true);
  begin
    perform public.collection_move_specimens(p_from, p_into, p_marker);
    update public.care_profile c set species_id = p_into
     where c.species_id = p_from and not exists (
       select from public.care_profile o where o.account_id = c.account_id and o.species_id = p_into);
  exception when others then
    perform set_config('app.merge_from', '', true);
    perform set_config('app.merge_into', '', true);
    raise;
  end;
  perform set_config('app.merge_from', '', true);
  perform set_config('app.merge_into', '', true);
end
$$;
revoke all on function public.collection_merge_entry(uuid, uuid, text) from public;
grant execute on function public.collection_merge_entry(uuid, uuid, text) to pflanzendex_app;
