-- module: ai
-- US-VAR-03 (issue 1344, assumption of 2026-12-31): an open AI draft that names a merged cultivar entry, by its id or (a
-- wish or a decision of Discover) by its name, resolves to the remaining entry when the keeper adopts it. AI tasks stay.
-- - The owner policy opens only open or expired drafts whose text holds one of the terms of a running merge: the
--   setting `app.merge_terms` is transaction-local and cleared on every way out. The application role is never the owner.
-- - Nothing leaves the function, no account id and no content.
-- Expand only (US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '1min';

create policy entry_merge on public.ai_draft for all to current_user
  using (public.is_reviewer() and status in ('open', 'expired') and exists (
    select from unnest(string_to_array(current_setting('app.merge_terms', true), chr(10))) as t(term)
     where strpos(content::text, t.term) > 0 or strpos(coalesce(reference, ''), t.term) > 0))
  with check (public.is_reviewer() and status in ('open', 'expired') and exists (
    select from unnest(string_to_array(current_setting('app.merge_terms', true), chr(10))) as t(term)
     where strpos(content::text, t.term) > 0 or strpos(coalesce(reference, ''), t.term) > 0));

-- After the catalog merged the pair. The ids are replaced in every draft; the names only in the two types that carry
-- names instead of an id, and only where the whole text value is the former name.
create function public.ai_merge_entry(p_from uuid, p_into uuid) returns void
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  merged public.catalog_merge;
  target public.species;
  latin_from text;
  latin_into text;
  german_from text;
  german_into text;
  d record;
  new_content text;
  new_key text;
  new_reference text;
begin
  if not public.is_reviewer() then
    raise exception 'Only operators or reviewers merge entries' using errcode = '42501';
  end if;
  select * into merged from public.catalog_merge m where m.from_species_id = p_from and m.into_species_id = p_into;
  if not found then
    raise exception 'These entries are not merged' using errcode = '22023';
  end if;
  select * into target from public.species where id = p_into;
  -- The quoted form is one whole JSON string.
  latin_from := to_json(merged.former_name)::text;
  latin_into := to_json(target.latin_name)::text;
  german_from := to_json(merged.former_german_name)::text;
  german_into := to_json(coalesce(target.german_name, target.latin_name))::text;
  perform set_config('app.merge_terms',
    array_to_string(array_remove(array[p_from::text, p_into::text, latin_from, latin_into, german_from, german_into,
      merged.former_name, target.latin_name], null), chr(10)), true);
  begin
    for d in select id, type, content::text as content, content_key, reference from public.ai_draft
              where status = 'open' for update
    loop
      new_content := replace(d.content, p_from::text, p_into::text);
      new_key := replace(d.content_key, p_from::text, p_into::text);
      new_reference := replace(d.reference, p_from::text, p_into::text);
      if d.type in ('wish', 'discover_decision') then
        new_content := replace(new_content, latin_from, latin_into);
        new_key := replace(new_key, latin_from, latin_into);
        if german_from is not null then
          new_content := replace(new_content, german_from, german_into);
          new_key := replace(new_key, german_from, german_into);
        end if;
        if new_reference = merged.former_name then
          new_reference := target.latin_name;
        end if;
      end if;
      continue when new_content = d.content and new_key = d.content_key
        and new_reference is not distinct from d.reference;
      begin
        update public.ai_draft set content = new_content::jsonb, content_key = new_key, reference = new_reference
         where id = d.id;
      exception when unique_violation or check_violation then
        -- The keeper holds the same draft for the remaining entry already, or the text would grow past its limit:
        -- this one expires and stays readable (P-10).
        update public.ai_draft set status = 'expired' where id = d.id;
      end;
    end loop;
  exception when others then
    perform set_config('app.merge_terms', '', true);
    raise;
  end;
  perform set_config('app.merge_terms', '', true);
end
$$;
revoke all on function public.ai_merge_entry(uuid, uuid) from public;
grant execute on function public.ai_merge_entry(uuid, uuid) to pflanzendex_app;
