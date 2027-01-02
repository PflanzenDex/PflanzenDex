-- module: catalog
-- US-VAR-01, issue 3443 (point 2) and issue 3462: a repropose keeps the trade names of the entry and their sources.
-- `catalog_repropose` (0013, replaced in 0014) deleted every species_name row of the entry and re-inserted the names of the
-- payload. The payload never carries a trade name (the species API maps only the Latin, synonym, German and English names),
-- so a taken-back and rejected entry that its creator proposed again lost its accepted trade names (0058, 0059) and their
-- sources (0045). This file replaces the function with the same signature, checks and result as 0014, and changes two things:
-- (1) the delete keeps the rows with field 'trade'; (2) the insert ignores the payload elements with field 'trade', so a
--     payload cannot add a trade name, and the source keys of a payload element are never read (the insert names three columns).
-- A payload element without a field still fails the insert, as before: the test is `is distinct from`, not `<>`, because
-- `<>` with a null field is null and would skip the element silently (P-03, P-10).
-- Expand only in effect (US-DEV-07): one function replaced with the same signature and result; no table, column, index,
-- policy or grant changes. The grants of 0014 stay: REVOKE ALL FROM PUBLIC, GRANT ALL TO pflanzendex_app.
set lock_timeout = '5s';
set statement_timeout = '2min';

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
      -- The trade names with their sources stay (US-VAR-01): only the other names are replaced by the payload.
      delete from public.species_name where species_id = p_species and field <> 'trade';
      insert into public.species_name (species_id, field, display, norm)
        select p_species, n->>'field', n->>'display', n->>'norm' from jsonb_array_elements(p_names) n
         where n->>'field' is distinct from 'trade';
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
