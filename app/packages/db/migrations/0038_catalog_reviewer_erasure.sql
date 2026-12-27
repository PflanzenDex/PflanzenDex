-- module: catalog
-- US-ACC-04, US-BES-16 (issue 3344, issue 3345): the erasure of a reviewer failed on the corrections the reviewer decided.
-- The foreign key catalog_correction_decided_by_fkey clears decided_by (ON DELETE SET NULL), the guard refused that change
-- (42501, "A correction is decided by a reviewer only"), and erase_account() rolled back, so the account stayed.
-- 1. The guard lets through a change that only clears decided_by when the statement runs as the table owner: the foreign
--    key action, or erase_account(), which runs with the owner's rights. A statement of pflanzendex_app is refused as before,
--    so a keeper or a reviewer still cannot clear decided_by by hand.
-- 2. The citation of an accepted correction without a source is "keeper correction: <reason>": a 19-character prefix and a
--    reason of up to 500 characters, so up to 519 characters (issue 3345). Every other citation stays at 500.
-- Expand only (US-DEV-07): no row is changed. The citation check is replaced by a looser one that accepts every value the
-- previous one did, so the previous app version keeps working.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. the guard: the baseline body plus the exemption after the no-op check. Invoker rights, as before.
create or replace function public.catalog_correction_guard() returns trigger
    language plpgsql
    as $_$
begin
  if tg_op = 'INSERT' then
    execute format('select %I from species where id = $1', new.field) into new.old_value using new.species_id;
    new.status := 'open';
    new.created_at := now();
    new.decided_by := null;
    new.decided_at := null;
    new.decision_reason := null;
    return new;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if to_jsonb(new) = to_jsonb(old) then
    return new;
  end if;
  -- The erasure of the decider: the foreign key clears decided_by and nothing else. Only the owner's rights (the foreign
  -- key action, erase_account()) get here; a statement of pflanzendex_app does not run as the owner.
  if new.decided_by is null and to_jsonb(new) - 'decided_by' = to_jsonb(old) - 'decided_by' and current_user <> 'pflanzendex_app' then
    return new;
  end if;
  if current_setting('app.correction_decision', true) is distinct from 'on' then
    raise exception 'A correction is decided by a reviewer only' using errcode = '42501';
  end if;
  if old.status <> 'open' then
    raise exception 'Correction is already decided' using errcode = '42501';
  end if;
  if (new.id, new.account_id, new.species_id, new.field, new.old_value, new.proposed_value, new.reason, new.source, new.created_at)
     is distinct from (old.id, old.account_id, old.species_id, old.field, old.old_value, old.proposed_value, old.reason, old.source, old.created_at) then
    raise exception 'Correction: the content is immutable' using errcode = '42501';
  end if;
  return new;
end
$_$;

-- 2. the citation limit. The new check accepts everything the old one did and, in addition, the keeper's citation of up to
--    519 characters. Added without validation and validated afterwards: the new check is looser, so no existing row fails.
-- The check is replaced in the same transaction by a wider one that accepts every value the old one did, so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
ALTER TABLE public.catalog_field_provenance DROP CONSTRAINT catalog_field_provenance_citation_check;
ALTER TABLE public.catalog_field_provenance ADD CONSTRAINT catalog_field_provenance_citation_check CHECK (
  ((char_length(citation) >= 1) AND ((char_length(citation) <= 500) OR (starts_with(citation, 'keeper correction: ') AND (char_length(citation) <= 519))))
) NOT VALID;
-- The catalog holds one row per catalog value (a few thousand species, a few rows each), and the new check is looser than the
-- old one, so the validation scan under the lock finds nothing to reject and stays short (0015 and 0017 use the same argument).
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.catalog_field_provenance VALIDATE CONSTRAINT catalog_field_provenance_citation_check;
