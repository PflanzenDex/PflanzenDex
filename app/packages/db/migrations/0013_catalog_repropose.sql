-- module: catalog
-- US-BES-10, issue 2083 (Q-166): a rejected proposal goes back to its creator's review queue, in place. The species keeps
-- its id, so every reference stays. The rejected values and the reason are kept as a history row (decision
-- `proposed_again` with a snapshot of the values as they were, P-10).
-- The application role has no write on `species` or `species_name`, so the owner writes, through the one function
-- `catalog_repropose` (SECURITY DEFINER). The function checks in the database that the caller created the species
-- and that it is rejected (P-03, P-04).
-- (1) review_decision: the second decision value and the snapshot column.
-- (2) Owner-only policies (TO current_user), each scoped by the transaction setting `app.repropose` (the species id,
--     set by the function; empty elsewhere, so they open nothing there): the log row, the species row, its names.
-- (3) review_case_guard: one more transition, rejected -> proposal, allowed only when the owner runs it for the case's
--     creator (current_user is not the application role) and the setting names this case. The other rules stay.
-- (4) catalog_repropose: returns 'ok', or 'not_found', 'not_rejected' or 'not_yours' with nothing written.
-- Expand only (US-DEV-07): one check widened, one nullable column, one grant, policies, one replaced guard and one new
-- function. No column is dropped; the previous app version keeps working.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The decision log: the repropose decision and the snapshot of the rejected species (row and names).
-- The new check is a superset of the old one (both old values stay allowed), so no guarantee is dropped.
-- squawk-ignore ban-drop-constraint
ALTER TABLE public.review_decision DROP CONSTRAINT review_decision_decision_check;
ALTER TABLE public.review_decision ADD CONSTRAINT review_decision_decision_check
    CHECK (decision IN ('approval_taken_back', 'proposed_again')) NOT VALID;
-- review_decision holds one row per reviewer decision, so the validation scan under its lock stays short.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.review_decision VALIDATE CONSTRAINT review_decision_decision_check;
ALTER TABLE public.review_decision ADD COLUMN snapshot jsonb;
GRANT SELECT (snapshot) ON public.review_decision TO pflanzendex_app;

-- 2. Owner-only policies, scoped by the setting the function sets.
CREATE POLICY repropose_log ON public.review_decision FOR INSERT TO current_user
    WITH CHECK (decision = 'proposed_again');
CREATE POLICY repropose_species ON public.species FOR UPDATE TO current_user
    USING (current_setting('app.repropose', true) = id::text)
    WITH CHECK (current_setting('app.repropose', true) = id::text);
CREATE POLICY repropose_names ON public.species_name FOR DELETE TO current_user
    USING (current_setting('app.repropose', true) = species_id::text);

-- 3. function review_case_guard: the 0010 body, plus the repropose transition before the reviewer check.
CREATE OR REPLACE FUNCTION public.review_case_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('proposal', 'ai_unreviewed') and not (new.status = 'curated' and is_reviewer()) then
      raise exception 'Review status % may only be created by a reviewer', new.status using errcode = '42501';
    end if;
    new.reason := null;
    new.merged_into := null;
    new.latin_name := null;
    new.merged_into_latin_name := null;
    new.reviewed_by := case when new.status = 'curated' then current_account() end;
    new.reviewed_at := case when new.status = 'curated' then now() end;
    return new;
  end if;
  if to_jsonb(new) = to_jsonb(old) then
    return new;
  end if;
  if to_jsonb(new) - 'account_id' - 'reviewed_by' = to_jsonb(old) - 'account_id' - 'reviewed_by'
     and (new.account_id is null or new.account_id = old.account_id)
     and (new.reviewed_by is null or new.reviewed_by = old.reviewed_by) then
    return new;
  end if;
  if (new.id, new.account_id, new.object_kind, new.object_id, new.created_at)
     is distinct from (old.id, old.account_id, old.object_kind, old.object_id, old.created_at) then
    raise exception 'Review case: the assignment is immutable' using errcode = '42501';
  end if;
  -- A rejected proposal goes back to the queue only through `catalog_repropose`: the owner runs it for the creator (the
  -- application role may not) and the setting names this case's species (US-BES-10, issue 2083). The rejection is
  -- cleared; the function keeps it in the decision log.
  if old.status = 'rejected' and new.status = 'proposal' and current_user <> 'pflanzendex_app'
     and current_setting('app.repropose', true) = new.object_id::text and old.account_id = current_account() then
    new.reason := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.latin_name := null;
    new.merged_into := null;
    new.merged_into_latin_name := null;
    return new;
  end if;
  if not is_reviewer() then
    raise exception 'Only operators or reviewers change the review status' using errcode = '42501';
  end if;
  -- An approval goes back to a proposal only by the operator (US-BES-10, Q-165); the reason is set by the function.
  if new.status = 'proposal' and old.status in ('curated', 'reviewed') then
    if not is_operator() then
      raise exception 'Only the operator takes an approval back' using errcode = '42501';
    end if;
    new.reviewed_by := current_account();
    new.reviewed_at := now();
    return new;
  end if;
  if new.status in ('proposal', 'ai_unreviewed', 'curated') then
    raise exception 'Review status % cannot be set afterwards', new.status using errcode = '42501';
  end if;
  -- Only an open proposal can be decided; a decided case is final (P-10: nothing is decided twice).
  if old.status not in ('proposal', 'ai_unreviewed') then
    raise exception 'Review case is already decided' using errcode = '42501';
  end if;
  if new.status = 'merged' and not exists (
       select from review_case t
        where t.object_kind = 'species' and t.object_id = new.merged_into and t.status in ('curated', 'reviewed')) then
    raise exception 'Merge target is not an approved species' using errcode = '42501';
  end if;
  new.reviewed_by := current_account();
  new.reviewed_at := now();
  if new.object_kind = 'species' and new.status in ('rejected', 'merged') then
    new.latin_name := (select s.latin_name from public.species s where s.id = new.object_id);
  end if;
  if new.status = 'merged' then
    new.merged_into_latin_name := (select t.latin_name from public.species t where t.id = new.merged_into);
  end if;
  return new;
end
$$;

-- 4. function catalog_repropose: one rejected species of the caller goes back to the queue, in place. The order matters:
--    the case moves first (a race with another repropose changes nothing), then the history row takes the values as they
--    were, then the species and its names are replaced. The caller's account is `current_account()`.
CREATE FUNCTION public.catalog_repropose(p_species uuid, p_values jsonb, p_names jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  c public.review_case;
  s public.species;
begin
  select * into c from public.review_case where object_kind = 'species' and object_id = p_species;
  if not found then return 'not_found'; end if;
  if c.account_id is distinct from current_account() then return 'not_yours'; end if;
  if c.status <> 'rejected' then return 'not_rejected'; end if;
  perform set_config('app.repropose', p_species::text, true);
  select * into s from public.species where id = p_species for update;
  if not found then return 'not_found'; end if;
  update public.review_case set status = 'proposal' where id = c.id and status = 'rejected';
  if not found then return 'not_rejected'; end if;
  insert into public.review_decision (account_id, case_id, decision, reason, decided_by, snapshot)
    values (c.account_id, c.id, 'proposed_again', c.reason, current_account(),
            jsonb_build_object(
              'species', to_jsonb(s),
              'names', coalesce((select jsonb_agg(jsonb_build_object('field', n.field, 'display', n.display))
                                   from public.species_name n where n.species_id = p_species), '[]'::jsonb)));
  update public.species x set
      latin_name = r.latin_name, genus = r.genus, epithet = r.epithet, cultivar = r.cultivar,
      german_name = r.german_name, english_name = r.english_name, family_german = r.family_german,
      family_latin = r.family_latin, difficulty = r.difficulty, standard_level = r.standard_level,
      light_demand_lux = r.light_demand_lux, soft_leaf = r.soft_leaf, dormancy_from = r.dormancy_from,
      dormancy_until = r.dormancy_until, location_hint = r.location_hint, growth_measure = r.growth_measure,
      etiolation_signs = r.etiolation_signs, watering_hint = r.watering_hint, substrate = r.substrate,
      pruning = r.pruning, growth_hacks = r.growth_hacks, success_criteria = r.success_criteria,
      botanical_story = r.botanical_story, source = r.source
    from jsonb_populate_record(s, p_values) r
   where x.id = p_species;
  delete from public.species_name where species_id = p_species;
  insert into public.species_name (species_id, field, display, norm)
    select p_species, n->>'field', n->>'display', n->>'norm' from jsonb_array_elements(p_names) n;
  return 'ok';
end
$$;
REVOKE ALL ON FUNCTION public.catalog_repropose(uuid, jsonb, jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.catalog_repropose(uuid, jsonb, jsonb) TO pflanzendex_app;
