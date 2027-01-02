-- module: equipment
-- US-SUB-01 (issue 1350, DM-SUB-01, DM-SUB-02): substrate components (the shared catalog and the keeper's own private
-- ones) and the keeper's stock of them. They replace the consumable type `Substrate` (US-EQU-05).
-- Owner decisions 2027-01-01/02: every equipment entry of type `Substrate` is converted. A name match with a catalog
-- component becomes stock of it, every other entry stays as the keeper's own private component; nothing is lost (P-10).
-- Shared substrate entries leave the friends' view.
--
-- Expand step (US-DEV-07): the old rows are copied, never changed or deleted, and no constraint gets tighter, so the
-- previous app version keeps working. What it still writes to a `Substrate` entry after this migration (rollout,
-- rollback) reaches the stock through a trigger; an entry it deletes leaves the stock in place.
-- A catalog property stands only with the page it comes from and the date it was read (P-08).

set lock_timeout = '5s';
set statement_timeout = '60s';

create table substrate_component (
  id uuid primary key default gen_random_uuid(),
  -- Null: shared catalog; else the keeper's own private component. Deliberately not named account_id: catalog rows
  -- belong to nobody, so the row rules are written by hand below, as for the species catalog.
  owner_account_id uuid references account (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  other_names text[] not null default '{}',
  drainage text check (drainage in ('low', 'medium', 'high')),
  drainage_source_url text check (drainage_source_url ~ '^https?://'),
  drainage_source_date date,
  water_holding text check (water_holding in ('low', 'medium', 'high')),
  water_holding_source_url text check (water_holding_source_url ~ '^https?://'),
  water_holding_source_date date,
  ph_min numeric(3, 1) check (ph_min between 0 and 14),
  ph_max numeric(3, 1) check (ph_max between 0 and 14),
  ph_source_url text check (ph_source_url ~ '^https?://'),
  ph_source_date date,
  breakdown text check (breakdown in ('stable', 'slow', 'fast')),
  breakdown_source_url text check (breakdown_source_url ~ '^https?://'),
  breakdown_source_date date,
  created_at timestamptz not null default now(),
  -- A value has its source and date, and a source stands only with a value (P-08).
  constraint substrate_component_drainage_source check (
    num_nulls(drainage, drainage_source_url, drainage_source_date) in (0, 3)),
  constraint substrate_component_water_holding_source check (
    num_nulls(water_holding, water_holding_source_url, water_holding_source_date) in (0, 3)),
  constraint substrate_component_ph_source check (
    num_nulls(ph_min, ph_max, ph_source_url, ph_source_date) in (0, 4) and ph_min <= ph_max),
  constraint substrate_component_breakdown_source check (
    num_nulls(breakdown, breakdown_source_url, breakdown_source_date) in (0, 3))
);

create index substrate_component_owner on substrate_component (owner_account_id);
create unique index substrate_component_catalog_name on substrate_component (lower(name))
  where owner_account_id is null;
create unique index substrate_component_own_name on substrate_component (owner_account_id, lower(name))
  where owner_account_id is not null;

create table component_stock (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references account (id) on delete cascade,
  -- A catalog component or the keeper's own one. The trigger below refuses a foreign one (foreign keys skip row rules).
  component_id uuid not null references substrate_component (id),
  supply text not null default 'available' check (supply in ('available', 'low', 'empty')),
  -- Local date of the last supply change (DM-SUB-02, NFR-08).
  changed_on date not null,
  own_name text check (char_length(own_name) between 1 and 80),
  manufacturer text check (char_length(manufacturer) between 1 and 80),
  model text check (char_length(model) between 1 and 80),
  product_id text check (
    char_length(product_id) between 1 and 60 and product_id !~* '://' and product_id !~* '^www\.'),
  price_eur numeric(10, 2) check (price_eur between 0 and 100000),
  bought_at date,
  note text check (char_length(note) between 1 and 500),
  -- Carried over from the old entry so that nothing is lost; no output reads them.
  shared boolean not null default false,
  share_note text check (char_length(share_note) between 1 and 300),
  -- The equipment entry this stock was converted from; removing the stock entry removes that entry too.
  origin_equipment_id uuid,
  created_at timestamptz not null default now(),
  unique (account_id, component_id),
  foreign key (account_id, origin_equipment_id) references equipment (account_id, id)
    on delete set null (origin_equipment_id)
);

create index component_stock_component on component_stock (component_id);
create index component_stock_origin on component_stock (account_id, origin_equipment_id);

-- The one definition of "this account may use that component": a catalog component or its own one. Other modules ask
-- here as well (the wish of a component).
create function substrate_component_visible(p_component uuid, p_account uuid) returns boolean
  language sql stable
  set search_path = public, pg_temp
as $$
  select exists (
    select 1 from substrate_component c
     where c.id = p_component and (c.owner_account_id is null or c.owner_account_id = p_account))
$$;

create function component_stock_component_visible() returns trigger
  language plpgsql
  set search_path = public, pg_temp
as $$
begin
  if not substrate_component_visible(new.component_id, new.account_id) then
    raise exception 'The component is not available to this account' using errcode = '23503';
  end if;
  return new;
end
$$;

create trigger component_stock_component before insert or update of component_id, account_id on component_stock
  for each row execute function component_stock_component_visible();

insert into substrate_component (name, other_names) values
  ('Perlite', array['Perlit', 'Blähperlit', 'Expanded perlite']),
  ('Bims', array['Bimsstein', 'Bimskies', 'Pumice']),
  ('Lavagestein', array['Lava', 'Lavagranulat', 'Lava rock', 'Scoria']),
  ('Seramis', array['Tongranulat', 'Pflanzgranulat', 'Clay granules']),
  ('Kokos-Chips', array['Kokoschips', 'Coco chips', 'Coconut husk chips']),
  ('Kokosfaser', array['Coir', 'Coco coir', 'Kokossubstrat']),
  ('Pinienrinde', array['Pine bark']),
  ('Sphagnum', array['Torfmoos', 'Sphagnum moss']),
  ('Wurmhumus', array['Wurmkompost', 'Vermicompost', 'Worm castings']),
  ('Aktivkohle', array['Activated carbon', 'Activated charcoal']),
  ('Zeolith', array['Zeolite', 'Klinoptilolith', 'Clinoptilolite']),
  ('Akadama', array['Akadama-Erde', 'Akadama soil']),
  ('Erde', array['Blumenerde', 'Pflanzerde', 'Potting soil', 'Potting mix']);

-- Properties: one statement per property, each value with the page it was read on. A component that is missing here, or a
-- property without a citable or an unambiguous source, stays unknown (P-08).
update substrate_component c
   set drainage = v.value, drainage_source_url = v.url, drainage_source_date = date '2027-01-02'
  from (values
    ('Perlite', 'high', 'https://ask.ifas.ufl.edu/publication/EP623/pdf')
  ) as v (name, value, url)
 where c.name = v.name and c.owner_account_id is null;

update substrate_component c
   set water_holding = v.value, water_holding_source_url = v.url, water_holding_source_date = date '2027-01-02'
  from (values
    ('Bims', 'medium', 'https://ask.ifas.ufl.edu/publication/EP623/pdf'),
    ('Seramis', 'high', 'https://www.seramis.de/pflanz-granulat-f%C3%BCr-zimmerpflanzen'),
    ('Kokosfaser', 'high', 'https://www.lsuagcenter.com/~/media/system/d/6/0/f/d60f319b064cade1f3330913f83bdbab/growing%20media%20for%20containers%20part%201%20-%20the%20organicspdf.pdf'),
    ('Sphagnum', 'high', 'https://secure.aos.org/media/Content-Images/PDFs/MediaMania.pdf'),
    ('Zeolith', 'high', 'https://extension.arizona.edu/sites/default/files/2024-08/az1851-2020.pdf'),
    ('Akadama', 'medium', 'https://www.mdpi.com/2223-7747/15/17/2592')
  ) as v (name, value, url)
 where c.name = v.name and c.owner_account_id is null;

update substrate_component c
   set ph_min = v.low, ph_max = v.high, ph_source_url = v.url, ph_source_date = date '2027-01-02'
  from (values
    ('Seramis', 5.7, 5.7, 'https://www.seramis.de/pflanz-granulat-f%C3%BCr-zimmerpflanzen'),
    ('Kokosfaser', 5.5, 6.8, 'https://ask.ifas.ufl.edu/publication/EP623/pdf'),
    ('Sphagnum', 3.5, 3.5, 'https://secure.aos.org/media/Content-Images/PDFs/MediaMania.pdf'),
    ('Akadama', 5.5, 6.5, 'https://www.mdpi.com/2223-7747/15/17/2592')
  ) as v (name, low, high, url)
 where c.name = v.name and c.owner_account_id is null;

update substrate_component c
   set breakdown = v.value, breakdown_source_url = v.url, breakdown_source_date = date '2027-01-02'
  from (values
    ('Perlite', 'stable', 'https://ask.ifas.ufl.edu/publication/EP623/pdf'),
    ('Bims', 'stable', 'https://hesspumice.com/downloads/PDFs/informational/whitePapers/Whitepaper-Pumice_and_Perlite_Comparative.pdf'),
    ('Lavagestein', 'stable', 'https://secure.aos.org/media/Content-Images/PDFs/MediaMania.pdf'),
    ('Seramis', 'stable', 'https://www.seramis.de/pflanz-granulat-f%C3%BCr-zimmerpflanzen'),
    ('Kokos-Chips', 'slow', 'https://aos.org/orchids/orchid-pests-diseases/fungus-gnats.aspx'),
    ('Kokosfaser', 'slow', 'https://aos.org/orchids/orchid-pests-diseases/fungus-gnats.aspx')
  ) as v (name, value, url)
 where c.name = v.name and c.owner_account_id is null;

-- The one definition of "matches": the name or one of the other names, apart from case and outer spaces.
create function substrate_name_matches(c substrate_component, p_name text) returns boolean
  language sql immutable
  set search_path = public, pg_temp
as $$
  select lower(btrim(p_name)) in (select lower(n) from unnest(array_append(c.other_names, c.name)) as n)
$$;

-- The local calendar date of a moment for an account: in its own time zone, UTC only without a known one (NFR-08).
create function substrate_local_date(p_account uuid, p_at timestamptz) returns date
  language sql stable
  set search_path = public, pg_temp
as $$
  select (p_at at time zone coalesce(
    (select d.time_zone from public.account_data d join pg_catalog.pg_timezone_names n on n.name = d.time_zone
      where d.account_id = p_account),
    'UTC'))::date
$$;

-- Copies one old entry into the stock, once (`origin_equipment_id`). It becomes stock of the catalog component it
-- matches, unless the account has that one in stock already; else the keeper's own component under its name. It never
-- fails on a taken name, so the write of the previous app version that triggers it goes through.
create function substrate_convert(e equipment) returns void
  language plpgsql
  set search_path = public, pg_temp
as $$
declare
  target uuid;
  candidate text := e.name;
  attempt integer := 1;
begin
  if exists (select 1 from component_stock s where s.account_id = e.account_id and s.origin_equipment_id = e.id) then
    return;
  end if;
  select c.id into target from substrate_component c
   where c.owner_account_id is null and substrate_name_matches(c, e.name)
     and not exists (select 1 from component_stock s where s.account_id = e.account_id and s.component_id = c.id);
  while target is null loop
    select c.id into target from substrate_component c
     where c.owner_account_id = e.account_id and lower(c.name) = lower(candidate);
    if target is null then
      insert into substrate_component (owner_account_id, name, created_at)
      values (e.account_id, candidate, e.created_at) returning id into target;
    elsif exists (select 1 from component_stock s where s.account_id = e.account_id and s.component_id = target) then
      attempt := attempt + 1;
      -- The component needs a free name; the entry keeps showing the old one (`own_name` below).
      candidate := left(e.name, 74) || ' (' || attempt || ')';
      target := null;
    end if;
  end loop;
  insert into component_stock (account_id, component_id, supply, changed_on, own_name, manufacturer, model,
    product_id, price_eur, bought_at, note, shared, share_note, origin_equipment_id, created_at)
  select e.account_id, c.id, coalesce(e.supply, 'available'), substrate_local_date(e.account_id, e.created_at),
         nullif(e.name, c.name), e.manufacturer, e.model, e.product_id, e.price_eur, e.bought_at, e.note, e.shared,
         e.share_note, e.id, e.created_at
    from substrate_component c where c.id = target;
end
$$;

-- Conversion of the old entries, account by account: `equipment` forces row security and the migration owner has no
-- BYPASSRLS, so each account is visited in its own context (as in 0057). The old rows stay untouched. The newest entry
-- goes first, so it takes the catalog component when several entries match the same one.
do $$
declare
  acct uuid;
  entry public.equipment%rowtype;
  mine text := nullif(current_setting('app.account_id', true), '');
begin
  for acct in select id from public.account loop
    perform set_config('app.account_id', acct::text, true);
    for entry in
      select * from public.equipment e where e.account_id = acct and e.type = 'Substrate'
       order by e.bought_at desc nulls last, e.created_at desc, e.id desc
    loop
      perform public.substrate_convert(entry);
    end loop;
  end loop;
  perform set_config('app.account_id', coalesce(mine, ''), true);
end
$$;

-- Row rules (P-04, P-05). Catalog rows: everybody reads them, the application writes none. Own rows: the owner alone
-- reads, adds and removes them; none is changed (proposing one comes with the review queue).
alter table substrate_component enable row level security;
alter table substrate_component force row level security;
create policy read_catalog_and_own on substrate_component for select
  using (owner_account_id is null or owner_account_id = current_account());
create policy insert_own on substrate_component for insert
  with check (owner_account_id = current_account());
create policy delete_own on substrate_component for delete
  using (owner_account_id = current_account());
grant select, insert, delete on substrate_component to pflanzendex_app;

select tenant_protection('component_stock');

-- The previous app version still writes `Substrate` entries: a new one is converted, a change of an old one reaches its
-- stock entry. Only the changed fields are taken over, so a later change made in the stock is kept for the others.
create function equipment_substrate_sync() returns trigger
  language plpgsql
  set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    update component_stock s
       set supply = case when new.supply is distinct from old.supply
             then coalesce(new.supply, 'available') else s.supply end,
           changed_on = case when new.supply is distinct from old.supply
             then substrate_local_date(new.account_id, now()) else s.changed_on end,
           own_name = case when new.name is distinct from old.name then nullif(new.name, c.name) else s.own_name end,
           manufacturer = case when new.manufacturer is distinct from old.manufacturer
             then new.manufacturer else s.manufacturer end,
           model = case when new.model is distinct from old.model then new.model else s.model end,
           product_id = case when new.product_id is distinct from old.product_id
             then new.product_id else s.product_id end,
           price_eur = case when new.price_eur is distinct from old.price_eur then new.price_eur else s.price_eur end,
           bought_at = case when new.bought_at is distinct from old.bought_at then new.bought_at else s.bought_at end,
           note = case when new.note is distinct from old.note then new.note else s.note end,
           shared = case when new.shared is distinct from old.shared then new.shared else s.shared end,
           share_note = case when new.share_note is distinct from old.share_note
             then new.share_note else s.share_note end
      from substrate_component c
     where s.account_id = new.account_id and s.origin_equipment_id = new.id and c.id = s.component_id;
    if found then
      return null;
    end if;
  end if;
  perform substrate_convert(new);
  return null;
end
$$;

create trigger equipment_substrate_sync after insert or update on equipment
  for each row when (new.type = 'Substrate') execute function equipment_substrate_sync();

-- Friends no longer see substrate entries (owner decision 2027-01-02); the rest of the function is unchanged, and so is
-- its signature, so the previous app version keeps working.
create or replace function friend_equipment(p_owner uuid)
  returns table (equipment_id uuid, type text, name text, model text, lux_ceiling integer, note text)
  language plpgsql security definer
  set search_path to 'public', 'pg_temp'
as $$
#variable_conflict use_column
declare
  me uuid := current_account();
  mine text := nullif(current_setting('app.account_id', true), '');
begin
  if me is null then
    raise exception 'Reading shared equipment needs an account' using errcode = '42501';
  end if;
  if not exists (select from public.friendship
                  where account_id = me and other_id = p_owner and status = 'confirmed') then
    return;
  end if;
  perform set_config('app.account_id', p_owner::text, true);
  if exists (select from public.friendship
              where account_id = p_owner and other_id = me and status = 'confirmed') then
    return query
      select e.id, e.type, e.name, e.model, z.lux_ceiling, e.share_note
        from public.equipment e
        left join public.light_zone z on z.account_id = e.account_id and z.id = e.light_zone_id
       where e.account_id = p_owner and e.shared and e.status is distinct from 'retired' and e.type <> 'Substrate'
       order by lower(e.name), e.id;
  end if;
  perform set_config('app.account_id', coalesce(mine, ''), true);
end
$$;
