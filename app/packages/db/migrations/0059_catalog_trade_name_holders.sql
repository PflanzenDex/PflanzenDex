-- module: catalog
-- US-VAR-01 (issue 3440), security review: a pending or rejected entry does not block the accept of a trade name. Only an
-- approved entry (curated or reviewed, the set of `open_trade_name_duplicates` in 0055) holds a name against an accept; the
-- unique index of 0015 still refuses a trade name that a concurrent accept took first. Expand only: the function keeps its
-- name, its arguments and its privileges (0055 creates it without `security definer`, and `create or replace` keeps that).
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The accept of a trade name (0055 section 7) with the holder check limited to approved entries. The outcomes are the
--    same as before: 'accepted', 'no_change' (the entry holds the name already), 'name_taken' (another approved entry holds
--    it as a name or a trade name, or a concurrent accept took the trade name first).
create or replace function public.accept_trade_name(p_species uuid, p_norm text, p_display text) returns text
    language plpgsql
    set search_path to 'public', 'pg_temp'
    as $$
begin
  if exists (select from public.species_name sn where sn.species_id = p_species and sn.norm = p_norm) then
    return 'no_change';
  end if;
  if exists (select from public.species_name sn where sn.species_id <> p_species and sn.norm = p_norm
               and public.species_status(sn.species_id) in ('curated', 'reviewed')) then
    return 'name_taken';
  end if;
  perform set_config('app.correction_decision', 'on', true);
  begin
    insert into public.species_name (species_id, field, display, norm) values (p_species, 'trade', p_display, p_norm);
  exception when unique_violation then
    perform set_config('app.correction_decision', 'off', true);
    return 'name_taken';
  end;
  perform set_config('app.correction_decision', 'off', true);
  return 'accepted';
end
$$;
revoke all on function public.accept_trade_name(uuid, text, text) from public;
