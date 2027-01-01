-- module: wishlist
-- US-VAR-03, DM-BES-06 (issue 1344, owner decision 2026-12-31): a wish that is named after a merged cultivar entry takes
-- the name of the remaining one. Wishes refer to the catalog by name only. If the keeper already has an open wish for
-- the remaining entry, both wishes stay as they are; nothing is deleted. A "Später" of Discover moves the same way.
-- - The owner policies open only rows that name one of the two entries of a running merge: the setting
--   `app.merge_wish_keys` is transaction-local and cleared on every way out. The application role is never the owner.
-- - No account id leaves the function: it returns a count.
-- Expand only (US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The normal form of a wish name, the same as `wishNameKey` in core: no diacritics, lower case, single spaces. Wishes
-- from before `name_key` have none.
create function public.wishlist_name_key(p_name text) returns text
    language sql immutable
    set search_path to 'public', 'pg_temp'
    as $$
  select btrim(regexp_replace(lower(regexp_replace(normalize(p_name, NFD), U&'[\0300-\036F]', '', 'g')), '\s+', ' ', 'g'))
$$;

create policy entry_merge on public.wish for all to current_user
  using (public.is_reviewer() and type = 'plant' and coalesce(name_key, public.wishlist_name_key(name))
         = any (string_to_array(current_setting('app.merge_wish_keys', true), chr(10))))
  with check (public.is_reviewer() and type = 'plant' and coalesce(name_key, public.wishlist_name_key(name))
              = any (string_to_array(current_setting('app.merge_wish_keys', true), chr(10))));
create policy entry_merge on public.discover_postponement for all to current_user
  using (public.is_reviewer() and name_key = any (string_to_array(current_setting('app.merge_wish_keys', true), chr(10))))
  with check (public.is_reviewer()
              and name_key = any (string_to_array(current_setting('app.merge_wish_keys', true), chr(10))));

-- Counts the plant wishes that name the merged entry (`p_apply` false, for the preview) or renames them (`p_apply`
-- true, after the catalog merged the pair, when the names are those of the record of the merge).
create function public.wishlist_merge_entry(p_from uuid, p_into uuid, p_apply boolean) returns bigint
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  old_keys text[];
  new_keys text[];
  target public.species;
  r record;
  n bigint;
begin
  if not public.is_reviewer() then
    raise exception 'Only operators or reviewers merge entries' using errcode = '42501';
  end if;
  if p_from = p_into then
    raise exception 'These entries are not merged' using errcode = '22023';
  end if;
  if p_apply then
    select array[public.wishlist_name_key(m.former_name), public.wishlist_name_key(m.former_german_name)] into old_keys
      from public.catalog_merge m where m.from_species_id = p_from and m.into_species_id = p_into;
  else
    select array[public.wishlist_name_key(s.latin_name), public.wishlist_name_key(public.catalog_former_german(p_from))]
      into old_keys from public.species s where s.id = p_from;
  end if;
  if old_keys is null then
    raise exception 'These entries are not merged' using errcode = '22023';
  end if;
  old_keys := array_remove(old_keys, null);
  select * into target from public.species where id = p_into;
  new_keys := array_remove(
    array[public.wishlist_name_key(target.latin_name), public.wishlist_name_key(target.german_name)], null);
  perform set_config('app.merge_wish_keys', array_to_string(old_keys || new_keys, chr(10)), true);
  begin
    select count(*) into n from public.wish w
     where w.type = 'plant' and coalesce(w.name_key, public.wishlist_name_key(w.name)) = any (old_keys);
    if p_apply then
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
        exception when unique_violation then
          -- Another open wish holds the name (for example an equipment wish): this one stays as it is.
          null;
        end;
      end loop;
      for r in select p.id from public.discover_postponement p where p.name_key = any (old_keys) for update
      loop
        begin
          update public.discover_postponement
             set name = target.latin_name, name_key = public.wishlist_name_key(target.latin_name)
           where id = r.id;
        exception when unique_violation then
          null;
        end;
      end loop;
    end if;
  exception when others then
    perform set_config('app.merge_wish_keys', '', true);
    raise;
  end;
  perform set_config('app.merge_wish_keys', '', true);
  return n;
end
$$;
revoke all on function public.wishlist_merge_entry(uuid, uuid, boolean) from public;
grant execute on function public.wishlist_merge_entry(uuid, uuid, boolean) to pflanzendex_app;
