-- module: wishlist
-- US-SUB-01 (issue 1350, US-EQU-08): the component a substrate wish asks for, so "Gekauft" sets that stock to available.
-- Expand step (US-DEV-07): a new column without a value for old wishes; the previous app version neither reads nor
-- writes it. An old wish without it is matched by its name.
-- No foreign key: `wish` belongs to the module `wishlist`, which does not depend on `equipment` (AB-10); a component
-- that is gone is found again by name. The trigger refuses a component the account cannot see.

set lock_timeout = '5s';
set statement_timeout = '60s';

alter table wish add column if not exists substrate_component_id uuid;

create function wish_substrate_component_visible() returns trigger
  language plpgsql
  set search_path = public, pg_temp
as $$
begin
  if not substrate_component_visible(new.substrate_component_id, new.account_id) then
    raise exception 'The component is not available to this account' using errcode = '23503';
  end if;
  return new;
end
$$;

create trigger wish_substrate_component before insert or update of substrate_component_id on wish
  for each row when (new.substrate_component_id is not null)
  execute function wish_substrate_component_visible();
