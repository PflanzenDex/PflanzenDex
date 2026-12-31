-- module: catalog
-- US-VAR-01, FR-VAR-01 (issue 1344): a cultivar entry approved before approval linked it (0043) gets its species, the
-- approved entry with the same genus and epithet and no cultivar. An entry without epithet (a hybrid) matches none
-- (null equals nothing), and a link that exists stays.
-- Data only (US-DEV-07): the column exists, and the previous app version reads it as before.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- `species` forces row security on its owner too: the policy `catalog_fill` lets the owner update. The setting ends
-- with this transaction.
select set_config('app.catalog_fill', 'on', true);
update public.species c
   set parent_species_id = p.id
  from public.species p
 where c.cultivar is not null
   and c.parent_species_id is null
   and c.review_status in ('curated', 'reviewed')
   and p.cultivar is null
   and p.review_status in ('curated', 'reviewed')
   and p.genus = c.genus
   and p.epithet = c.epithet;
