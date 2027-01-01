-- module: catalog
-- US-VAR-01, issue 3484 (owner decision 2027-01-01) and issue 3483.
-- (1) A rename of the Latin name keeps the trade names of the entry and clears their stored sources (source, link, license,
--     retrieved_on): a source states the name it was found under. The rename is the change of the key of the Latin name
--     (`species_name.norm` of field 'latin', compared with `is distinct from`), so quotes and case do not count. The history
--     of a repropose keeps the four columns of every name in its snapshot, so nothing disappears silently (P-10).
--     `catalog_repropose` (0060) is replaced with the same signature, checks and result.
-- (2) `review_move_trade_names(p_from, p_into)` moves the trade names of a merged proposal to the entry it is merged into
--     (issue 3483). Only a reviewer moves them, and only for a case that is merged into that target (P-04). The owner's
--     policy `trade_move` opens the trade rows of the two entries for the call only (the pattern of `merge_names`, 0048).
-- Expand only (US-DEV-07): no table, column or index changes; one function replaced, one function added, two policies and
-- the grants. No existing row changes: the clear applies to the next rename, and the move to the next merge (no backfill).
set lock_timeout = '5s';
set statement_timeout = '2min';

-- The clear of the sources runs under a narrow owner policy, open only for the entry of the running repropose (0013).
create policy repropose_trade_sources on public.species_name for update to current_user
  using (current_setting('app.repropose', true) = species_id::text)
  with check (current_setting('app.repropose', true) = species_id::text);

-- The move runs under a narrow owner policy, open only for the trade rows of the running move (0048 `merge_names`).
create policy trade_move on public.species_name for all to current_user
  using (public.is_reviewer() and field = 'trade'
         and species_id = nullif(current_setting('app.trade_from', true), '')::uuid)
  with check (public.is_reviewer() and field = 'trade'
         and species_id = nullif(current_setting('app.trade_into', true), '')::uuid);

CREATE OR REPLACE FUNCTION public.catalog_repropose(p_species uuid, p_values jsonb, p_names jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  c public.review_case;
  s public.species;
  outcome text := 'ok';
  stored_key text;
  new_key text;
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
                  'names', coalesce((select jsonb_agg(jsonb_build_object('field', n.field, 'display', n.display,
                                                   'source', n.source, 'link', n.link, 'license', n.license,
                                                   'retrieved_on', to_char(n.retrieved_on, 'YYYY-MM-DD')))
                                       from public.species_name n where n.species_id = p_species), '[]'::jsonb)));
      select n.norm into stored_key from public.species_name n where n.species_id = p_species and n.field = 'latin';
      select n->>'norm' into new_key from jsonb_array_elements(p_names) n where n->>'field' = 'latin' limit 1;
      -- A rename clears the sources of the trade names, and keeps the names (US-VAR-01, issue 3484).
      if stored_key is distinct from new_key then
        update public.species_name set source = null, link = null, license = null, retrieved_on = null
         where species_id = p_species and field = 'trade';
      end if;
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

-- The move of the trade names of a merged proposal (issue 3483). Refused for anyone but a reviewer, and for a case that is
-- not merged into p_into. Returns the number of names moved; the settings are cleared on the exit paths too.
create function public.review_move_trade_names(p_from uuid, p_into uuid) returns integer
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  moved integer := 0;
begin
  if not public.is_reviewer() then
    raise exception 'not a reviewer' using errcode = '42501';
  end if;
  if not exists (select from public.review_case c
                  where c.object_kind = 'species' and c.object_id = p_from
                    and c.status = 'merged' and c.merged_into = p_into) then
    raise exception 'no merge into the target' using errcode = '42501';
  end if;
  perform set_config('app.trade_from', p_from::text, true);
  perform set_config('app.trade_into', p_into::text, true);
  begin
    update public.species_name set species_id = p_into
     where species_id = p_from and field = 'trade';
    get diagnostics moved = row_count;
  exception when others then
    perform set_config('app.trade_from', '', true);
    perform set_config('app.trade_into', '', true);
    raise;
  end;
  perform set_config('app.trade_from', '', true);
  perform set_config('app.trade_into', '', true);
  return moved;
end
$$;
REVOKE ALL ON FUNCTION public.review_move_trade_names(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_move_trade_names(uuid, uuid) TO pflanzendex_app;
