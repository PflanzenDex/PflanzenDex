-- module: catalog
-- US-VAR-01, FR-VAR-01, DM-VAR-01 (issue 1344): approving a keeper-proposed cultivar links it to its approved species.
-- The application role has no write on `species`, so the owner writes, through one function that checks the reviewer
-- role in the database (P-03, P-04), like `catalog_repropose`.
-- Expand only (US-DEV-07): one new function and one new trigger. The previous app version calls neither and keeps
-- working: without a link the column stays null, as before.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- 1. Sets the species of the cultivar behind a review case. It returns false, with nothing written, if the caller is no
--    reviewer, the case is not about a cultivar, or the parent is no approved species (any more). The owner updates the
--    row through the policy `lock_for_merge` (reviewers only).
create function public.catalog_link_parent(p_case uuid, p_parent uuid) returns boolean
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
begin
  if not public.is_reviewer() then
    return false;
  end if;
  update public.species s set parent_species_id = p_parent
    from public.review_case v
   where v.id = p_case and v.object_kind = 'species' and v.object_id = s.id and s.cultivar is not null
     and exists (select from public.species p
                  where p.id = p_parent and p.cultivar is null and p.review_status in ('curated', 'reviewed'));
  return found;
end
$$;
revoke all on function public.catalog_link_parent(uuid, uuid) from public;
grant execute on function public.catalog_link_parent(uuid, uuid) to pflanzendex_app;

-- 2. A species that gets another Latin name or cultivar (a proposal sent again) loses the link; the next approval sets
--    it anew. Without this the check `species_parent_kind_check` would refuse a cultivar that is sent again without one.
create function public.species_drop_stale_parent() returns trigger
    language plpgsql
    as $$
begin
  new.parent_species_id := null;
  return new;
end
$$;
create trigger species_drop_stale_parent before update of latin_name, cultivar on public.species
    for each row when (new.latin_name is distinct from old.latin_name or new.cultivar is distinct from old.cultivar)
    execute function public.species_drop_stale_parent();
