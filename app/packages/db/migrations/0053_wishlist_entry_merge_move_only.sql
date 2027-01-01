-- module: wishlist
-- US-VAR-03, DM-BES-06 (issue 1344, security review 2026-12-31): two changes to `wishlist_merge_entry` of 0050.
-- - P-05: it counts nothing. A number of wishes can point at one keeper.
-- - The Latin name of the remaining entry may be longer (160 characters) than a wish may carry (120). Such a wish stays
--   as it is, like one that clashes with another wish, and the merge does not fail for it.
-- The function of 0050 is not on `dev`, so no released app calls it (expand/contract, US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The function of 0050 has not left this branch: no released app calls it.
-- squawk-ignore ban-drop-function
drop function public.wishlist_merge_entry(uuid, uuid, boolean);

-- Renames the plant wishes and the postponed decisions that carry the name of the merged entry, after the catalog merged
-- the pair; the names are those of the record of the merge.
create function public.wishlist_merge_entry(p_from uuid, p_into uuid) returns void
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  old_keys text[];
  new_keys text[];
  target public.species;
  r record;
begin
  if not public.is_reviewer() then
    raise exception 'Only operators or reviewers merge entries' using errcode = '42501';
  end if;
  select array[public.wishlist_name_key(m.former_name), public.wishlist_name_key(m.former_german_name)] into old_keys
    from public.catalog_merge m where m.from_species_id = p_from and m.into_species_id = p_into;
  if old_keys is null then
    raise exception 'These entries are not merged' using errcode = '22023';
  end if;
  old_keys := array_remove(old_keys, null);
  select * into target from public.species where id = p_into;
  new_keys := array_remove(
    array[public.wishlist_name_key(target.latin_name), public.wishlist_name_key(target.german_name)], null);
  perform set_config('app.merge_wish_keys', array_to_string(old_keys || new_keys, chr(10)), true);
  begin
    for r in select w.id, w.account_id, w.status from public.wish w
              where w.type = 'plant' and coalesce(w.name_key, public.wishlist_name_key(w.name)) = any (old_keys)
              order by w.account_id, w.created_at, w.id for update
    loop
      -- An open wish stays as it is when the keeper already wishes for the remaining entry.
      if r.status = 'wishlist' and exists (
           select from public.wish o
            where o.account_id = r.account_id and o.id <> r.id and o.type = 'plant' and o.status = 'wishlist'
              and coalesce(o.name_key, public.wishlist_name_key(o.name)) = any (new_keys)) then
        continue;
      end if;
      begin
        update public.wish
           set name = target.latin_name, german = target.german_name,
               name_key = public.wishlist_name_key(target.latin_name)
         where id = r.id;
      exception when unique_violation or check_violation then
        -- Another open wish holds the name (for example an equipment wish), or the name is longer than a wish may carry:
        -- this one stays as it is.
        null;
      end;
    end loop;
    for r in select p.id from public.discover_postponement p where p.name_key = any (old_keys) for update
    loop
      begin
        update public.discover_postponement
           set name = target.latin_name, name_key = public.wishlist_name_key(target.latin_name)
         where id = r.id;
      exception when unique_violation or check_violation then
        null;
      end;
    end loop;
  exception when others then
    perform set_config('app.merge_wish_keys', '', true);
    raise;
  end;
  perform set_config('app.merge_wish_keys', '', true);
end
$$;
revoke all on function public.wishlist_merge_entry(uuid, uuid) from public;
grant execute on function public.wishlist_merge_entry(uuid, uuid) to pflanzendex_app;
