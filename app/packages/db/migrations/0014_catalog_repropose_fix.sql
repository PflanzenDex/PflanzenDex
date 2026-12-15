-- module: catalog
-- US-BES-10, issue 2083 (Q-166): corrections of 0013 that reached no dev and no shared database (security notes 2083-sec).
-- 0013 is in the branch history and its checksum is fixed, so its text stays; this file changes what 0013 left wrong.
-- (1) `catalog_repropose` clears the transaction-local setting `app.repropose` on every exit once it is set: 'ok',
--     'not_found', 'not_rejected' and an error. The same clear is in `take_back_approval` (0012). After an error the
--     statement and its transaction end, so no later SQL reads the setting; the clear in the handler only re-raises.
-- (2) The owner-only policy `repropose_log` of 0013 is dropped. The 0013 header said that the setting scoped it, and it
--     did not: its only check was `decision = 'proposed_again'`. It is not needed: the function writes the decision row
--     for `c.account_id`, which the function has checked to be `current_account()`, so the tenant policy admits the row.
-- Expand only in effect (US-DEV-07): one policy dropped and one function replaced with the same signature and result;
-- no table, column or grant changes.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The policy the function does not need (see (2) above). The tenant policy `tenant` on review_decision admits the row.
DROP POLICY repropose_log ON public.review_decision;

-- 2. function catalog_repropose: one rejected species of the caller goes back to the queue, in place. The order matters:
--    the case moves first (a race with another repropose changes nothing), then the history row takes the values as they
--    were, then the species and its names are replaced. The caller's account is `current_account()`. The exits before the
--    setting is set (not_found, not_yours, not_rejected) write nothing and leave the setting as it was, which is empty.
CREATE OR REPLACE FUNCTION public.catalog_repropose(p_species uuid, p_values jsonb, p_names jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  c public.review_case;
  s public.species;
  outcome text := 'ok';
begin
  select * into c from public.review_case where object_kind = 'species' and object_id = p_species;
  if not found then return 'not_found'; end if;
  if c.account_id is distinct from current_account() then return 'not_yours'; end if;
  if c.status <> 'rejected' then return 'not_rejected'; end if;
  perform set_config('app.repropose', p_species::text, true);
  begin
    <<write>> begin
      select * into s from public.species where id = p_species for update;
      if not found then outcome := 'not_found'; exit write; end if;
      update public.review_case set status = 'proposal' where id = c.id and status = 'rejected';
      if not found then outcome := 'not_rejected'; exit write; end if;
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
    end write;
  exception when others then
    perform set_config('app.repropose', '', true);
    raise;
  end;
  perform set_config('app.repropose', '', true);
  return outcome;
end
$$;
REVOKE ALL ON FUNCTION public.catalog_repropose(uuid, jsonb, jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.catalog_repropose(uuid, jsonb, jsonb) TO pflanzendex_app;
